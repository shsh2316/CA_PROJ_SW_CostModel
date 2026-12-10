using System;
using System.Collections.Generic;
using System.Configuration;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Xml;

/// <summary>
/// Signs people in against the company's LDAP web service (LDAP_API.asmx), called from the server:
///   Authenticate_Ldap_INLINE (username, password)  ->  "True|..." when the user ID and password are right, "False|..." otherwise
///   GetUserdata_BE_INLINE (usernameorsapid)        ->  "USER_NAME:...;FULLNAME:...;SAPID:...;EMAIL:...;MOBILE:..."
/// By default it speaks SOAP 1.1, as a Visual Studio service reference does (SOAP is always on in an ASMX service; its HTTP POST
/// protocol is off for remote callers unless the service enables it). LdapProtocol=post uses the HTTP POST binding instead.
/// appSettings: LdapApiUrl (the .asmx address), LdapProtocol (soap | post), LdapApiCertThumbprint (optional, see ValidateCertificate),
/// LdapTimeoutSeconds, LdapUseProxy (false: connect directly, not through the server's proxy settings).
/// The password is only passed on to the service; it is never stored or logged here.
/// </summary>
public static class LdapClient
{
    public enum Outcome { Ok, Rejected, Unavailable }

    public sealed class Result
    {
        public Outcome Outcome;
        public string Reason;   // short, for the login page: "certificate not trusted", "no answer in time", ...
        public string Detail;   // for the server log only; never shown to the person signing in
    }

    /// <summary>The service could not be used; Reason is short and safe to show, Detail is for the log.</summary>
    public sealed class ServiceException : Exception
    {
        public readonly string Reason;
        public ServiceException(string reason, string detail, Exception inner = null) : base(detail, inner) { Reason = reason; }
    }

    public sealed class UserInfo
    {
        public string UserName, FullName, SapId, Email, Mobile;
    }

    static string Setting(string key) { return (ConfigurationManager.AppSettings[key] ?? "").Trim(); }

    static string ApiUrl { get { return Setting("LdapApiUrl").TrimEnd('/'); } }

    public static bool Configured { get { return ApiUrl.Length > 0; } }

    public static bool UseSoap { get { return !Setting("LdapProtocol").Equals("post", StringComparison.OrdinalIgnoreCase); } }

    public const string Ns = "http://tempuri.org/";

    static int TimeoutMs
    {
        get
        {
            int s;
            return (Int32.TryParse(Setting("LdapTimeoutSeconds"), out s) && s >= 3 && s <= 120 ? s : 15) * 1000;
        }
    }

    /// <summary>Checks the user ID and password. Unavailable: the service could not be reached or gave an answer that is not one.</summary>
    public static Result Authenticate(string userId, string password)
    {
        if (!Configured) return new Result { Outcome = Outcome.Unavailable, Reason = "not set up", Detail = "LdapApiUrl is not set in Web.config." };
        try
        {
            string answer = Call("Authenticate_Ldap_INLINE", "username", userId ?? "", "password", password ?? "");
            if (IsTrue(answer)) return new Result { Outcome = Outcome.Ok };
            if (answer.StartsWith("false", StringComparison.OrdinalIgnoreCase)) return new Result { Outcome = Outcome.Rejected, Detail = answer };
            return new Result { Outcome = Outcome.Unavailable, Reason = "unexpected answer", Detail = "Unexpected answer from the sign-in service: " + Clip(answer) };
        }
        catch (ServiceException ex)
        {
            return new Result { Outcome = Outcome.Unavailable, Reason = ex.Reason, Detail = ex.Message };
        }
        catch (Exception ex)
        {
            return new Result { Outcome = Outcome.Unavailable, Reason = "error", Detail = ex.GetType().Name + ": " + ex.Message };
        }
    }

    /// <summary>Name, SAP ID, email and mobile of a user ID; null when the service has no answer for it.</summary>
    public static UserInfo GetUser(string userId)
    {
        if (!Configured) return null;
        try
        {
            string answer = Call("GetUserdata_BE_INLINE", "usernameorsapid", userId ?? "");
            if (String.IsNullOrWhiteSpace(answer)) return null;
            Dictionary<string, string> f = ParseUserData(answer);
            string v;
            return new UserInfo
            {
                UserName = f.TryGetValue("USER_NAME", out v) ? v : null,
                FullName = f.TryGetValue("FULLNAME", out v) ? v : null,
                SapId = f.TryGetValue("SAPID", out v) ? v : null,
                Email = f.TryGetValue("EMAIL", out v) ? v : null,
                Mobile = f.TryGetValue("MOBILE", out v) ? v : null
            };
        }
        catch (Exception)
        {
            return null;   // the person is signed in all the same; their user ID stands in for the name
        }
    }

    /// <summary>"True|anything" (any case) means signed in.</summary>
    public static bool IsTrue(string answer)
    {
        string first = (answer ?? "").Split('|')[0].Trim();
        return first.Equals("true", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>"USER_NAME:jdoe; FULLNAME:John Doe; EMAIL:..." -> fields. A value may itself contain ':' (only the first one splits).</summary>
    public static Dictionary<string, string> ParseUserData(string answer)
    {
        var d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (string part in (answer ?? "").Split(';'))
        {
            int i = part.IndexOf(':');
            if (i <= 0) continue;
            string key = part.Substring(0, i).Trim(), value = part.Substring(i + 1).Trim();
            if (key.Length > 0 && !d.ContainsKey(key)) d[key] = value;
        }
        return d;
    }

    /// <summary>The text inside the service's XML &lt;string&gt; answer (or the body itself when it is not XML).</summary>
    public static string Unwrap(string body)
    {
        body = (body ?? "").Trim();
        if (!body.StartsWith("<", StringComparison.Ordinal)) return body;
        XmlDocument doc = LoadXml(body);
        return (doc.DocumentElement == null ? "" : doc.DocumentElement.InnerText).Trim();
    }

    /// <summary>
    /// Calls a method of the service with name/value pairs and returns its text answer.
    /// Throws ServiceException (with a short reason) when the service cannot be reached or does not answer properly.
    /// </summary>
    public static string Call(string method, params string[] nameValues)
    {
        if (!Configured)
            throw new ServiceException("not set up", "LdapApiUrl is missing or empty in the appSettings of this site's Web.config.");
        Uri address;
        if (!Uri.TryCreate(UseSoap ? ApiUrl : ApiUrl + "/" + method, UriKind.Absolute, out address)
            || (address.Scheme != Uri.UriSchemeHttps && address.Scheme != Uri.UriSchemeHttp))
            throw new ServiceException("not set up", "LdapApiUrl in Web.config is not a web address: " + Clip(ApiUrl, 200));
        var req = (HttpWebRequest)WebRequest.Create(address);
        req.Method = "POST";
        req.Timeout = req.ReadWriteTimeout = TimeoutMs;
        req.AllowAutoRedirect = false;
        req.KeepAlive = false;
        if (!Setting("LdapUseProxy").Equals("true", StringComparison.OrdinalIgnoreCase)) req.Proxy = null;   // internal address: go direct
        var check = new CertificateCheck();
        req.ServerCertificateValidationCallback = check.Validate;
        byte[] bytes;
        if (UseSoap)
        {
            req.ContentType = "text/xml; charset=utf-8";
            req.Headers["SOAPAction"] = "\"" + Ns + method + "\"";
            bytes = Encoding.UTF8.GetBytes(SoapEnvelope(method, nameValues));
        }
        else
        {
            req.ContentType = "application/x-www-form-urlencoded";
            var form = new StringBuilder();
            for (int k = 0; k + 1 < nameValues.Length; k += 2)
                form.Append(k == 0 ? "" : "&").Append(Uri.EscapeDataString(nameValues[k])).Append('=').Append(Uri.EscapeDataString(nameValues[k + 1]));
            bytes = Encoding.UTF8.GetBytes(form.ToString());
        }
        req.ContentLength = bytes.Length;
        string body;
        int status;
        try
        {
            using (Stream s = req.GetRequestStream()) s.Write(bytes, 0, bytes.Length);
            using (var res = (HttpWebResponse)req.GetResponse())
            {
                status = (int)res.StatusCode;
                body = ReadBody(res);
            }
        }
        catch (WebException ex)
        {
            var res = ex.Response as HttpWebResponse;
            if (res == null) throw Explain(ex, check);
            using (res)
            {
                status = (int)res.StatusCode;
                body = ReadBody(res);
            }
        }
        string fault = SoapFault(body);
        if (fault != null) throw new ServiceException("service error: " + Clip(fault, 120), "HTTP " + status + ", SOAP fault: " + fault);
        if (status != 200)
        {
            string hint = body.IndexOf("Request format is unrecognized", StringComparison.OrdinalIgnoreCase) >= 0
                ? " (the service does not accept this protocol: set LdapProtocol to soap)" : "";
            throw new ServiceException("HTTP " + status, "HTTP " + status + " from " + req.RequestUri + hint + ": " + Clip(body));
        }
        try { return UseSoap ? SoapResult(body, method) : Unwrap(body); }
        catch (XmlException ex) { throw new ServiceException("unexpected answer", "The answer is not the expected XML: " + ex.Message + ": " + Clip(body)); }
    }

    static string ReadBody(HttpWebResponse res)
    {
        using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
        {
            var buf = new char[65536];
            int n = reader.ReadBlock(buf, 0, buf.Length);
            return new string(buf, 0, n);
        }
    }

    static ServiceException Explain(WebException ex, CertificateCheck check)
    {
        string inner = ex.InnerException != null ? " (" + ex.InnerException.Message + ")" : "";
        string detail = ex.Status + ": " + ex.Message + inner;
        if (check.Problem != null)
            return new ServiceException("certificate not trusted", check.Problem + ". If this is the right service, put its thumbprint in LdapApiCertThumbprint. " + detail, ex);
        switch (ex.Status)
        {
            case WebExceptionStatus.Timeout: return new ServiceException("no answer in time", detail, ex);
            case WebExceptionStatus.NameResolutionFailure: return new ServiceException("address not found", detail, ex);
            case WebExceptionStatus.ConnectFailure: return new ServiceException("cannot connect", detail + " (firewall, address or port)", ex);
            case WebExceptionStatus.TrustFailure: return new ServiceException("certificate not trusted", detail, ex);
            case WebExceptionStatus.SecureChannelFailure: return new ServiceException("secure connection failed", detail + " (TLS version or cipher)", ex);
            case WebExceptionStatus.ProxyNameResolutionFailure: return new ServiceException("proxy not found", detail + " (set LdapUseProxy to false)", ex);
            default: return new ServiceException("cannot connect", detail, ex);
        }
    }

    /// <summary>The SOAP 1.1 request for a method of the service (values are XML-escaped).</summary>
    public static string SoapEnvelope(string method, params string[] nameValues)
    {
        var sb = new StringBuilder();
        var settings = new XmlWriterSettings { OmitXmlDeclaration = false, Encoding = new UTF8Encoding(false) };
        using (var w = XmlWriter.Create(new StringWriterUtf8(sb), settings))
        {
            w.WriteStartDocument();
            w.WriteStartElement("soap", "Envelope", "http://schemas.xmlsoap.org/soap/envelope/");
            w.WriteAttributeString("xmlns", "xsi", null, "http://www.w3.org/2001/XMLSchema-instance");
            w.WriteAttributeString("xmlns", "xsd", null, "http://www.w3.org/2001/XMLSchema");
            w.WriteStartElement("soap", "Body", "http://schemas.xmlsoap.org/soap/envelope/");
            w.WriteStartElement(method, Ns);
            for (int k = 0; k + 1 < nameValues.Length; k += 2)
                w.WriteElementString(nameValues[k], Ns, CleanXmlText(nameValues[k + 1]));
            w.WriteEndElement();
            w.WriteEndElement();
            w.WriteEndElement();
            w.WriteEndDocument();
        }
        return sb.ToString();
    }

    sealed class StringWriterUtf8 : StringWriter
    {
        public StringWriterUtf8(StringBuilder sb) : base(sb) { }
        public override Encoding Encoding { get { return Encoding.UTF8; } }
    }

    // characters XML cannot carry at all are dropped (they cannot be in a user ID or a typed password anyway)
    static string CleanXmlText(string v)
    {
        var sb = new StringBuilder(v.Length);
        foreach (char c in v) if (c == '\t' || c == '\n' || c == '\r' || c >= 0x20) sb.Append(c);
        return sb.ToString();
    }

    static XmlDocument LoadXml(string body)
    {
        var doc = new XmlDocument { XmlResolver = null };
        using (var reader = XmlReader.Create(new StringReader(body), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null }))
            doc.Load(reader);
        return doc;
    }

    /// <summary>The text of &lt;methodResult&gt; in a SOAP answer ("" when the element is empty or missing a value).</summary>
    public static string SoapResult(string body, string method)
    {
        XmlDocument doc = LoadXml((body ?? "").Trim());
        XmlNodeList found = doc.GetElementsByTagName(method + "Result", Ns);
        if (found.Count == 0)
        {
            if (doc.GetElementsByTagName(method + "Response", Ns).Count > 0) return "";   // a null answer
            throw new XmlException("no " + method + "Result element");
        }
        return found[0].InnerText.Trim();
    }

    /// <summary>The faultstring of a SOAP fault, or null when the body is not one.</summary>
    public static string SoapFault(string body)
    {
        body = (body ?? "").Trim();
        if (body.IndexOf("Fault", StringComparison.Ordinal) < 0 || !body.StartsWith("<", StringComparison.Ordinal)) return null;
        try
        {
            XmlDocument doc = LoadXml(body);
            if (doc.GetElementsByTagName("Fault", "http://schemas.xmlsoap.org/soap/envelope/").Count == 0
                && doc.GetElementsByTagName("Fault", "http://www.w3.org/2003/05/soap-envelope").Count == 0) return null;
            XmlNodeList fs = doc.GetElementsByTagName("faultstring");
            if (fs.Count > 0) return fs[0].InnerText.Trim();
            XmlNodeList txt = doc.GetElementsByTagName("Text", "http://www.w3.org/2003/05/soap-envelope");
            return txt.Count > 0 ? txt[0].InnerText.Trim() : "SOAP fault";
        }
        catch (XmlException) { return null; }
    }

    static string Clip(string s, int max = 300)
    {
        s = (s ?? "").Replace('\r', ' ').Replace('\n', ' ').Trim();
        return s.Length > max ? s.Substring(0, max) + "..." : s;
    }

    /// <summary>
    /// A certificate the server trusts is accepted as usual. The service is addressed by IP, so its certificate may not match the
    /// address or may be issued by the company's own authority: then it is accepted only when its thumbprint (SHA-1, as Windows
    /// shows it) equals appSettings LdapApiCertThumbprint. Certificate checks are never switched off as a whole.
    /// When a certificate is refused, Problem says why and gives its thumbprint, for the log and for ldapcheck.aspx.
    /// </summary>
    public sealed class CertificateCheck
    {
        public string Problem;
        public bool Validate(object sender, X509Certificate cert, X509Chain chain, SslPolicyErrors errors)
        {
            if (errors == SslPolicyErrors.None) return true;
            if (MatchesPin(cert)) return true;
            Problem = "Certificate refused (" + errors + ")" + (cert == null ? "" : ": subject " + cert.Subject + ", issuer " + cert.Issuer + ", thumbprint " + cert.GetCertHashString());
            return false;
        }
    }

    public static string PinnedThumbprint { get { return Setting("LdapApiCertThumbprint").Replace(" ", "").Replace(":", "").Replace("\u200e", ""); } }

    public static bool MatchesPin(X509Certificate cert)
    {
        string pinned = PinnedThumbprint;
        return pinned.Length > 0 && cert != null && String.Equals(cert.GetCertHashString(), pinned, StringComparison.OrdinalIgnoreCase);
    }

    public static string Url { get { return ApiUrl; } }
}
