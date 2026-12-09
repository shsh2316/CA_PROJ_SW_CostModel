using System;
using System.Diagnostics;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Web;
using System.Web.UI;

/// <summary>
/// ldapcheck.aspx: checks, step by step, that this site can use the LDAP sign-in service (address, connection, certificate,
/// answer). Opens only in a browser on the IIS server itself (LoginModule.IsServerItself); from anywhere else it is "not found".
/// The TLS step only does the handshake to read the certificate: it sends nothing, and it accepts the certificate only on the same
/// terms as the sign-in (trusted by Windows, or the pinned thumbprint).
/// </summary>
public partial class LdapCheckPage : Page
{
    protected string ResultHtml = "", UserValue = "";
    readonly StringBuilder html = new StringBuilder();

    protected void Page_Load(object sender, EventArgs e)
    {
        if (!LoginModule.IsServerItself(Request))
        {
            Response.Clear();
            Response.StatusCode = 404;
            Response.TrySkipIisCustomErrors = true;
            Response.End();
            return;
        }
        Response.Cache.SetCacheability(HttpCacheability.NoCache);
        Response.Cache.SetNoStore();

        Settings();
        Uri uri;
        if (Uri.TryCreate(LdapClient.Url, UriKind.Absolute, out uri))
        {
            IPAddress[] addresses = Dns(uri);
            if (addresses != null && Connect(uri) && uri.Scheme == Uri.UriSchemeHttps) Certificate(uri);
        }

        if (Request.HttpMethod == "POST")
        {
            string user = LoginModule.CleanLogin(Request.Form["user"] ?? "");
            string password = Request.Form["password"] ?? "";
            UserValue = user ?? "";
            if (user != null && LdapClient.Configured) TryUser(user, password);
        }
        ResultHtml = html.ToString();
    }

    void Settings()
    {
        Open("Settings");
        Row("Web.config", Code(Server.MapPath("~/Web.config")) + " " + Muted("(the settings below are read from this file)"));
        Row("LdapApiUrl", LdapClient.Url.Length > 0 ? Code(LdapClient.Url)
            : Bad("not set") + " " + Muted("Add <add key=\"LdapApiUrl\" value=\"https://172.18.23.160/caauth/LDAP_API.asmx\" /> inside <appSettings> of this file. Nothing below can be checked until it is set."));
        Row("Protocol", LdapClient.UseSoap ? "SOAP 1.1 (LdapProtocol = soap, as a Visual Studio service reference)" : "HTTP POST (LdapProtocol = post)");
        Row("LdapApiCertThumbprint", LdapClient.PinnedThumbprint.Length > 0 ? Code(LdapClient.PinnedThumbprint) : Muted("empty: only a certificate Windows trusts is accepted"));
        Row("Proxy", String.Equals(Setting("LdapUseProxy"), "true", StringComparison.OrdinalIgnoreCase) ? "the server's proxy settings (LdapUseProxy = true)" : "direct connection (LdapUseProxy = false)");
        Row("Timeout", Esc(Setting("LdapTimeoutSeconds") == "" ? "15" : Setting("LdapTimeoutSeconds")) + " s");
        Row("Site runs as", Esc(Environment.UserDomainName + "\\" + Environment.UserName) + Muted(" (application pool identity)"));
        Close();
    }

    IPAddress[] Dns(Uri uri)
    {
        Open("1. Address");
        try
        {
            IPAddress[] list = System.Net.Dns.GetHostAddresses(uri.DnsSafeHost);
            var names = new StringBuilder();
            foreach (IPAddress a in list) names.Append(names.Length > 0 ? ", " : "").Append(a);
            Row(Esc(uri.Host), Ok("found") + " " + Esc(names.ToString()));
            Close();
            return list;
        }
        catch (Exception ex)
        {
            Row(Esc(uri.Host), Bad("not found: ") + Esc(ex.Message));
            Close();
            return null;
        }
    }

    bool Connect(Uri uri)
    {
        Open("2. Connection");
        var watch = Stopwatch.StartNew();
        try
        {
            using (var tcp = new TcpClient())
            {
                IAsyncResult ar = tcp.BeginConnect(uri.DnsSafeHost, uri.Port, null, null);
                if (!ar.AsyncWaitHandle.WaitOne(TimeSpan.FromSeconds(10)))
                {
                    Row("Port " + uri.Port, Bad("no answer in 10 s") + " " + Muted("a firewall between this server and the service is dropping the connection"));
                    Close();
                    return false;
                }
                tcp.EndConnect(ar);
                Row("Port " + uri.Port, Ok("open") + " " + Muted("(" + watch.ElapsedMilliseconds + " ms)"));
                Close();
                return true;
            }
        }
        catch (Exception ex)
        {
            Row("Port " + uri.Port, Bad("refused: ") + Esc(ex.Message) + " " + Muted("(nothing listening, or a firewall rejects it)"));
            Close();
            return false;
        }
    }

    void Certificate(Uri uri)
    {
        Open("3. Certificate");
        X509Certificate2 seen = null;
        SslPolicyErrors seenErrors = SslPolicyErrors.None;
        string chainText = "";
        try
        {
            using (var tcp = new TcpClient())
            {
                tcp.ReceiveTimeout = tcp.SendTimeout = 15000;
                tcp.Connect(uri.DnsSafeHost, uri.Port);
                using (var ssl = new SslStream(tcp.GetStream(), false, (s, cert, chain, errors) =>
                {
                    if (cert != null) seen = new X509Certificate2(cert);
                    seenErrors = errors;
                    if (chain != null)
                        foreach (X509ChainStatus st in chain.ChainStatus) chainText += st.Status + ": " + st.StatusInformation.Trim() + " ";
                    return errors == SslPolicyErrors.None || LdapClient.MatchesPin(cert);
                }))
                {
                    try
                    {
                        ssl.AuthenticateAsClient(uri.DnsSafeHost);
                        Row("Secure connection", Ok("works") + " " + Muted(ssl.SslProtocol.ToString()));
                    }
                    catch (AuthenticationException ex)
                    {
                        Row("Secure connection", Bad("refused: ") + Esc(ex.Message + (ex.InnerException != null ? " (" + ex.InnerException.Message + ")" : "")));
                    }
                }
            }
        }
        catch (Exception ex)
        {
            Row("Secure connection", Bad("failed: ") + Esc(ex.Message) + " " + Muted("(TLS version or cipher not shared with the service)"));
        }
        if (seen != null)
        {
            Row("Issued to", Esc(seen.Subject));
            Row("Issued by", Esc(seen.Issuer));
            Row("Valid", Esc(seen.NotBefore.ToString("dd MMM yyyy")) + " to " + Esc(seen.NotAfter.ToString("dd MMM yyyy"))
                + (DateTime.Now > seen.NotAfter ? " " + Bad("expired") : ""));
            Row("Thumbprint", Code(seen.Thumbprint));
            if (seenErrors == SslPolicyErrors.None)
                Row("Trusted by Windows", Ok("yes"));
            else
            {
                Row("Trusted by Windows", Bad("no: ") + Esc(Explain(seenErrors)) + (chainText.Length > 0 ? " " + Muted(chainText) : ""));
                Row("Pinned thumbprint", LdapClient.MatchesPin(seen)
                    ? Ok("matches") + " " + Muted("so the sign-in accepts this certificate")
                    : Bad("does not match") + " " + Muted("If this is the company's LDAP service, put the thumbprint above in LdapApiCertThumbprint in Web.config (or install the company's root certificate on this server)."));
            }
        }
        Close();
    }

    static string Explain(SslPolicyErrors e)
    {
        var parts = new StringBuilder();
        if ((e & SslPolicyErrors.RemoteCertificateNameMismatch) != 0) parts.Append("the certificate is issued to another name than the address in LdapApiUrl; ");
        if ((e & SslPolicyErrors.RemoteCertificateChainErrors) != 0) parts.Append("its issuer is not trusted by this server (or it has expired); ");
        if ((e & SslPolicyErrors.RemoteCertificateNotAvailable) != 0) parts.Append("the service sent no certificate; ");
        return parts.ToString().TrimEnd(' ', ';');
    }

    void TryUser(string user, string password)
    {
        Open("4. Service answer for " + Esc(user));
        try
        {
            string raw = LdapClient.Call("GetUserdata_BE_INLINE", "usernameorsapid", user);
            Row("GetUserdata_BE_INLINE", Ok("answered") + (raw.Length == 0 ? " " + Muted("(empty: no such user)") : "") + "<pre>" + Esc(raw) + "</pre>");
        }
        catch (LdapClient.ServiceException ex)
        {
            Row("GetUserdata_BE_INLINE", Bad(ex.Reason) + "<pre>" + Esc(ex.Message) + "</pre>");
        }
        if (password.Length > 0)
        {
            LdapClient.Result r = LdapClient.Authenticate(user, password);
            string text = r.Outcome == LdapClient.Outcome.Ok ? Ok("signed in: user ID and password are right")
                : r.Outcome == LdapClient.Outcome.Rejected ? Bad("refused: the service says the user ID or password is wrong") + "<pre>" + Esc(r.Detail) + "</pre>"
                : Bad("service not usable: " + r.Reason) + "<pre>" + Esc(r.Detail) + "</pre>";
            Row("Authenticate_Ldap_INLINE", text);
        }
        Close();
    }

    static string Setting(string key) { return (System.Configuration.ConfigurationManager.AppSettings[key] ?? "").Trim(); }
    void Open(string title) { html.Append("<section><h2>").Append(title).Append("</h2><table>"); }
    void Close() { html.Append("</table></section>"); }
    void Row(string label, string valueHtml) { html.Append("<tr><td>").Append(label).Append("</td><td>").Append(valueHtml).Append("</td></tr>"); }
    static string Esc(string s) { return HttpUtility.HtmlEncode(s ?? ""); }
    static string Code(string s) { return "<code>" + Esc(s) + "</code>"; }
    static string Ok(string s) { return "<span class=\"ok\">" + Esc(s) + "</span>"; }
    static string Bad(string s) { return "<span class=\"bad\">" + Esc(s) + "</span>"; }
    static string Muted(string s) { return "<span class=\"muted\">" + Esc(s) + "</span>"; }
}
