using System;
using System.Collections.Generic;
using System.Configuration;
using System.Security.Principal;
using System.Text;
using System.Web;
using System.Web.Security;

/// <summary>
/// The site's sign-in, checked on every request.
/// Default.aspx is the login page: each person signs in with their company user ID and password, checked by the LDAP web
/// service (LdapClient). A correct sign-in sets a signed and encrypted cookie (machine key) holding the user ID and an expiry
/// time; this module reads it on each request. Without it, pages redirect to the login page and the API answers 401 with JSON.
/// Admins are the users marked IsAdmin in dbo.SwAppUser, plus appSettings AdminUsers (see CurrentUser). The Dashboard opens for
/// the user IDs in appSettings DashboardAdminUsers. Use HTTPS so the password and cookie are not readable on the network.
/// </summary>
public sealed class LoginModule : IHttpModule
{
    public const string AuthType = "CA-Login";
    const string CookieName = "CA_LOGIN";
    const string Purpose = "CA_LOGIN v2";
    const string TicketVersion = "v4";   // v4 = LDAP sign-in; cookies from the earlier shared-password sign-in (v2, v3) are no longer accepted
    public const string LoginPath = "~/Default.aspx";
    public const string DashboardRole = "dashboard";

    public void Init(HttpApplication app)
    {
        app.AuthenticateRequest += OnAuthenticateRequest;
    }

    public void Dispose() { }

    /// <summary>appSettings AllowSelfVerification = true lets a signed-in person verify entries they submitted themselves.</summary>
    public static bool AllowSelfVerification
    {
        get { return String.Equals(Setting("AllowSelfVerification"), "true", StringComparison.OrdinalIgnoreCase); }
    }

    static string Setting(string key)
    {
        return (ConfigurationManager.AppSettings[key] ?? "").Trim();
    }

    /// <summary>How long a sign-in lasts: appSettings LoginHours, 1 to 720 (8 when missing or not a number).</summary>
    static double SessionHours
    {
        get
        {
            double h;
            if (!Double.TryParse(Setting("LoginHours"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out h) || Double.IsNaN(h)) return 8;
            return Math.Min(720, Math.Max(1, h));
        }
    }

    static void OnAuthenticateRequest(object sender, EventArgs e)
    {
        HttpContext ctx = ((HttpApplication)sender).Context;
        string user = ReadCookie(ctx.Request);
        if (user != null)
        {
            ctx.User = new GenericPrincipal(new GenericIdentity(user, AuthType), IsDashboardAdminName(user) ? new[] { DashboardRole } : new string[0]);
            return;
        }
        string path = ctx.Request.AppRelativeCurrentExecutionFilePath ?? "~/";
        if (IsPublic(path)) return;
        if (path.Equals(LdapCheckPath, StringComparison.OrdinalIgnoreCase) && IsServerItself(ctx.Request)) return;
        Deny(ctx, path);
    }

    /// <summary>What can be opened without signing in: the login page and the files it needs.</summary>
    static bool IsPublic(string path)
    {
        if (path == "~/" || path.Equals(LoginPath, StringComparison.OrdinalIgnoreCase) || path.Equals("~/favicon.ico", StringComparison.OrdinalIgnoreCase))
            return true;
        foreach (string folder in PublicFolders)
            if (path.StartsWith(folder, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    // Files the login page needs: the site's own styles, scripts and fonts, and the libraries the login page uses
    // (Bootstrap and Font Awesome in Content, Scripts, Standards, fonts), all served from this site.
    static readonly string[] PublicFolders =
    {
        "~/SW_CostModel/web/assets/", "~/assets/", "~/Assets/", "~/Content/", "~/Scripts/", "~/Standards/", "~/fonts/"
    };

    /// <summary>The sign-in check page: opens only in a browser on the IIS server itself.</summary>
    public const string LdapCheckPath = "~/ldapcheck.aspx";

    /// <summary>The request comes from the server itself (not through a proxy that forwards someone else's request).</summary>
    public static bool IsServerItself(HttpRequest request)
    {
        return request.IsLocal && String.IsNullOrEmpty(request.Headers["X-Forwarded-For"]) && String.IsNullOrEmpty(request.Headers["Forwarded"]);
    }

    static void Deny(HttpContext ctx, string path)
    {
        HttpResponse res = ctx.Response;
        if (path.EndsWith(".ashx", StringComparison.OrdinalIgnoreCase))
        {
            res.Clear();
            res.StatusCode = 401;
            res.ContentType = "application/json";
            res.Write("{\"error\":{\"code\":\"unauthenticated\",\"message\":\"Sign in to continue.\"}}");
            res.TrySkipIisCustomErrors = true;
        }
        else
        {
            res.Redirect(VirtualPathUtility.ToAbsolute(LoginPath) + "?returnUrl=" + HttpUtility.UrlEncode(ctx.Request.RawUrl), false);
        }
        ctx.ApplicationInstance.CompleteRequest();
    }

    /* ---------- who may do what (appSettings lists) ---------- */

    /// <summary>True when the user ID is in a comma- or semicolon-separated list in appSettings (any case).</summary>
    static bool Listed(string key, string userId)
    {
        string id = CleanLogin(userId);
        if (id == null) return false;
        foreach (string x in Setting(key).Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries))
            if (String.Equals(x.Trim(), id, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    /// <summary>appSettings AdminUsers: user IDs that are always admins (the first admin; more are marked in dbo.SwAppUser).</summary>
    public static bool IsConfiguredAdmin(string userId) { return Listed("AdminUsers", userId); }

    /// <summary>appSettings DashboardAdminUsers: user IDs that may open the Dashboard.</summary>
    public static bool IsDashboardAdminName(string userId) { return Listed("DashboardAdminUsers", userId); }

    /// <summary>True when this request is signed in as one of the dashboard administrators.</summary>
    public static bool IsDashboardAdmin(HttpContext ctx)
    {
        return ctx != null && ctx.User != null && ctx.User.Identity != null && ctx.User.Identity.IsAuthenticated &&
            ctx.User.Identity.AuthenticationType == AuthType && ctx.User.IsInRole(DashboardRole);
    }

    /// <summary>A user ID as stored: trimmed, lower case, only letters, digits and . _ - @ (at most 100); null when nothing is left.</summary>
    public static string CleanLogin(string userId)
    {
        var sb = new StringBuilder();
        foreach (char c in (userId ?? "").Trim().ToLowerInvariant())
            if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-' || c == '@') sb.Append(c);
        string s = sb.ToString();
        if (s.Length > 100) s = s.Substring(0, 100);
        return s.Length == 0 ? null : s;
    }

    /* ---------- failed sign-ins: lock an address out for a while ---------- */

    const int MaxFailures = 5;
    static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(10), LockTime = TimeSpan.FromMinutes(5);
    static readonly Dictionary<string, Attempts> Failures = new Dictionary<string, Attempts>();

    sealed class Attempts
    {
        public int Count;
        public DateTime First, LockedUntil;
    }

    /// <summary>Whole minutes (at least 1) the address must wait, or 0 when it may try.</summary>
    public static int MinutesLockedOut(string address)
    {
        lock (Failures)
        {
            Attempts a;
            if (!Failures.TryGetValue(address ?? "", out a) || a.LockedUntil <= DateTime.UtcNow) return 0;
            return (int)Math.Max(1, Math.Ceiling((a.LockedUntil - DateTime.UtcNow).TotalMinutes));
        }
    }

    /// <summary>Counts a wrong password; after MaxFailures within ten minutes the address is locked out for five.</summary>
    public static void RegisterFailure(string address)
    {
        lock (Failures)
        {
            DateTime now = DateTime.UtcNow;
            if (Failures.Count > 5000)
            {
                var old = new List<string>();
                foreach (KeyValuePair<string, Attempts> kv in Failures)
                    if (kv.Value.LockedUntil < now && now - kv.Value.First > FailureWindow) old.Add(kv.Key);
                foreach (string k in old) Failures.Remove(k);
            }
            Attempts a;
            if (!Failures.TryGetValue(address ?? "", out a)) Failures[address ?? ""] = a = new Attempts { First = now };
            if (now - a.First > FailureWindow) { a.Count = 0; a.First = now; }
            if (++a.Count >= MaxFailures) { a.LockedUntil = now + LockTime; a.Count = 0; a.First = now; }
        }
    }

    public static void RegisterSuccess(string address)
    {
        lock (Failures) Failures.Remove(address ?? "");
    }

    /* ---------- cookie ---------- */

    /// <summary>Signs the person in under their user ID, after the LDAP service accepted their password.</summary>
    public static void SignIn(HttpContext ctx, string userId)
    {
        string login = CleanLogin(userId);
        if (login == null) throw new ArgumentException("No user ID.");
        string ticket = TicketVersion + "|" + DateTime.UtcNow.AddHours(SessionHours).Ticks + "|" + login;
        byte[] protectedBytes = MachineKey.Protect(Encoding.UTF8.GetBytes(ticket), Purpose);
        var cookie = new HttpCookie(CookieName, HttpServerUtility.UrlTokenEncode(protectedBytes))
        {
            HttpOnly = true,
            Secure = ctx.Request.IsSecureConnection,
            Path = ctx.Request.ApplicationPath
        };
#if !__MonoCS__
        cookie.SameSite = SameSiteMode.Lax;   // .NET Framework 4.7.2 and later (Mono, used only for testing off Windows, has no SameSite)
#endif
        ctx.Response.Cookies.Add(cookie);
    }

    public static void SignOut(HttpContext ctx)
    {
        var cookie = new HttpCookie(CookieName, "") { HttpOnly = true, Expires = DateTime.UtcNow.AddDays(-1), Path = ctx.Request.ApplicationPath };
        ctx.Response.Cookies.Add(cookie);
    }

    /// <summary>The signed-in user ID from the cookie, or null when there is no valid, unexpired cookie.</summary>
    static string ReadCookie(HttpRequest request)
    {
        HttpCookie cookie = request.Cookies[CookieName];
        if (cookie == null || String.IsNullOrEmpty(cookie.Value)) return null;
        try
        {
            byte[] bytes = MachineKey.Unprotect(HttpServerUtility.UrlTokenDecode(cookie.Value), Purpose);
            if (bytes == null) return null;
            // v4|expires|user ID
            string[] parts = Encoding.UTF8.GetString(bytes).Split(new[] { '|' }, 3);
            long expires;
            if (parts.Length != 3 || parts[0] != TicketVersion || !Int64.TryParse(parts[1], out expires)) return null;
            if (expires < DateTime.UtcNow.Ticks) return null;
            return CleanLogin(parts[2]);
        }
        catch (Exception)
        {
            return null;   // not ours, tampered with, or from before the machine key changed
        }
    }
}
