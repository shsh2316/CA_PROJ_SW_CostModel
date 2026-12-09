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
/// Signs people in against the company's LDAP web service (LDAP_API.asmx), called from the server with HTTP POST:
///   Authenticate_Ldap_INLINE (username, password)  ->  "True|..." when the user ID and password are right, "False|..." otherwise
///   GetUserdata_BE_INLINE (usernameorsapid)        ->  "USER_NAME:...;FULLNAME:...;SAPID:...;EMAIL:...;MOBILE:..."
/// Each answer is that text inside an XML &lt;string&gt; element (ASP.NET web service HTTP binding).
/// appSettings: LdapApiUrl (the .asmx address), LdapApiCertThumbprint (optional, see ValidateCertificate), LdapTimeoutSeconds.
/// The password is only passed on to the service; it is never stored or logged here.
/// </summary>
public static class LdapClient
{
    public enum Outcome { Ok, Rejected, Unavailable }

    public sealed class Result
    {
        public Outcome Outcome;
        public string Detail;   // for the server log only; never shown to the person signing in
    }

    public sealed class UserInfo
    {
        public string UserName, FullName, SapId, Email, Mobile;
    }

    static string Setting(string key) { return (ConfigurationManager.AppSettings[key] ?? "").Trim(); }

    static string ApiUrl { get { return Setting("LdapApiUrl").TrimEnd('/'); } }

    public static bool Configured { get { return ApiUrl.Length > 0; } }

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
        if (!Configured) return new Result { Outcome = Outcome.Unavailable, Detail = "LdapApiUrl is not set in Web.config." };
        try
        {
            string answer = Post("Authenticate_Ldap_INLINE", "username=" + Uri.EscapeDataString(userId ?? "") + "&password=" + Uri.EscapeDataString(password ?? ""));
            if (IsTrue(answer)) return new Result { Outcome = Outcome.Ok };
            if (answer.StartsWith("false", StringComparison.OrdinalIgnoreCase)) return new Result { Outcome = Outcome.Rejected, Detail = answer };
            return new Result { Outcome = Outcome.Unavailable, Detail = "Unexpected answer from the sign-in service." };
        }
        catch (Exception ex)
        {
            return new Result { Outcome = Outcome.Unavailable, Detail = ex.GetType().Name + ": " + ex.Message };
        }
    }

    /// <summary>Name, SAP ID, email and mobile of a user ID; null when the service has no answer for it.</summary>
    public static UserInfo GetUser(string userId)
    {
        if (!Configured) return null;
        try
        {
            string answer = Post("GetUserdata_BE_INLINE", "usernameorsapid=" + Uri.EscapeDataString(userId ?? ""));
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
        var doc = new XmlDocument { XmlResolver = null };
        using (var reader = XmlReader.Create(new StringReader(body), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null }))
            doc.Load(reader);
        return (doc.DocumentElement == null ? "" : doc.DocumentElement.InnerText).Trim();
    }

    static string Post(string method, string form)
    {
        var req = (HttpWebRequest)WebRequest.Create(ApiUrl + "/" + method);
        req.Method = "POST";
        req.ContentType = "application/x-www-form-urlencoded";
        req.Timeout = req.ReadWriteTimeout = TimeoutMs;
        req.AllowAutoRedirect = false;
        req.ServerCertificateValidationCallback = ValidateCertificate;
        byte[] bytes = Encoding.UTF8.GetBytes(form);
        req.ContentLength = bytes.Length;
        using (Stream s = req.GetRequestStream()) s.Write(bytes, 0, bytes.Length);
        using (var res = (HttpWebResponse)req.GetResponse())
        using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
            return Unwrap(reader.ReadToEnd());
    }

    /// <summary>
    /// A certificate the server trusts is accepted as usual. The service is addressed by IP, so its certificate may not match the
    /// address or may be issued by the company's own authority: then it is accepted only when its thumbprint (SHA-1, as Windows
    /// shows it) equals appSettings LdapApiCertThumbprint. Certificate checks are never switched off as a whole.
    /// </summary>
    static bool ValidateCertificate(object sender, X509Certificate cert, X509Chain chain, SslPolicyErrors errors)
    {
        if (errors == SslPolicyErrors.None) return true;
        string pinned = Setting("LdapApiCertThumbprint").Replace(" ", "").Replace(":", "");
        return pinned.Length > 0 && cert != null && String.Equals(cert.GetCertHashString(), pinned, StringComparison.OrdinalIgnoreCase);
    }
}
