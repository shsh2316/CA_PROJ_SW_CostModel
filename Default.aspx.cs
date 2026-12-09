using System;
using System.IO;
using System.Web;
using System.Web.Management;
using System.Web.UI;

/// <summary>
/// The login page (Default.aspx). Each person signs in with their company user ID and password, checked by the LDAP web service
/// (LdapClient); their name, email and SAP ID come from the same service. Errors are shown on the page, not in an alert box.
/// ?logout=1 signs out. After signing in the person goes back to the page they asked for.
/// The page has no server controls, so it needs no designer file.
/// </summary>
public partial class LoginPage : Page
{
    const string AppStart = "~/SW_CostModel/web/project_registry.aspx";

    // Written where Default.aspx has <%= ... %> / <%: ... %>. MessageHtml and LogoHtml are finished HTML.
    protected string MessageHtml = "", LogoHtml = "", UserValue = "";

    protected void Page_Load(object sender, EventArgs e)
    {
        Response.Cache.SetCacheability(HttpCacheability.NoCache);
        Response.Cache.SetNoStore();

        string logo = Server.MapPath("~/Assets/images/AMNS_Logo_Small.png");
        if (File.Exists(logo))
            LogoHtml = "<img class=\"logo\" src=\"" + HttpUtility.HtmlAttributeEncode(ResolveUrl("~/Assets/images/AMNS_Logo_Small.png")) + "\" alt=\"AM/NS India\">";

        if (Request.QueryString["logout"] == "1")
        {
            LoginModule.SignOut(Context);
            MessageHtml = "<span class=\"text-success\">You have been signed out.</span>";
            return;
        }

        if (Request.HttpMethod == "POST")
        {
            string address = Request.UserHostAddress;
            int wait = LoginModule.MinutesLockedOut(address);
            if (wait > 0)
            {
                MessageHtml = "Too many wrong passwords. Try again in " + wait + (wait == 1 ? " minute." : " minutes.");
                return;
            }
            string user = (Request.Form["user"] ?? "").Trim(), password = Request.Form["password"] ?? "";
            string login = LoginModule.CleanLogin(user);
            UserValue = user.Length > 100 ? user.Substring(0, 100) : user;
            if (login == null || password.Length == 0)
            {
                MessageHtml = "Enter your user ID and password.";
                return;
            }
            LdapClient.Result r = LdapClient.Authenticate(login, password);
            if (r.Outcome == LdapClient.Outcome.Unavailable)
            {
                // not the person's fault: no failed attempt is counted. The page shows a short reason; the details go to the event log.
                Log("Sign-in service not available for '" + login + "': " + r.Detail);
                MessageHtml = "The sign-in service cannot be reached just now" + (String.IsNullOrEmpty(r.Reason) ? "" : " (" + HttpUtility.HtmlEncode(r.Reason) + ")")
                    + ". Try again in a few minutes; if it keeps happening, tell the administrator.";
                return;
            }
            if (r.Outcome == LdapClient.Outcome.Rejected)
            {
                LoginModule.RegisterFailure(address);
                MessageHtml = "The user ID or password is not correct.";
                return;
            }
            LoginModule.RegisterSuccess(address);
            try { CurrentUser.Record(login, LdapClient.GetUser(login)); }
            catch (Exception ex) { Log("Could not record the details of '" + login + "': " + ex.Message); }   // the sign-in still counts
            LoginModule.SignIn(Context, login);
            Response.Redirect(ReturnTarget(), false);
            Context.ApplicationInstance.CompleteRequest();
            return;
        }

        // Sent here by the Dashboard: it needs the administrator's sign-in, so do not go straight back.
        if (Request.QueryString["admin"] == "1" && !LoginModule.IsDashboardAdmin(Context))
        {
            MessageHtml = "The Dashboard is only for its administrators. Sign in with a user ID that has access to it.";
            return;
        }

        // Already signed in: go straight on.
        if (Context.User != null && Context.User.Identity.IsAuthenticated)
        {
            Response.Redirect(ReturnTarget(), false);
            Context.ApplicationInstance.CompleteRequest();
        }
    }

    /// <summary>The page the person asked for before being sent here, if it is a path on this site; otherwise the estimator.</summary>
    string ReturnTarget()
    {
        string back = Request.QueryString["returnUrl"];
        return IsLocalPath(back) ? back : ResolveUrl(AppStart);
    }

    /// <summary>
    /// True only for a plain path on this site such as /SW_CostModel/web/project_report.aspx?fy=2025-26.
    /// Not allowed: another site (//host, /\host), anything with a control character (a tab or line break is dropped by
    /// browsers, so /&lt;tab&gt;/host would become //host), a backslash, or a path that is not rooted.
    /// </summary>
    public static bool IsLocalPath(string url)
    {
        if (String.IsNullOrEmpty(url) || url.Length > 2000 || url[0] != '/') return false;
        if (url.Length > 1 && (url[1] == '/' || url[1] == '\\')) return false;
        foreach (char c in url)
            if (c < 0x20 || c == 0x7f || c == '\\') return false;
        return true;
    }

    /// <summary>Writes to the Windows Application event log through ASP.NET health monitoring.</summary>
    static void Log(string message)
    {
#if !__MonoCS__
        try { new LoginEvent(message).Raise(); }
        catch (Exception) { }
#endif
    }

#if !__MonoCS__
    // Not in Mono, which is only used for testing off Windows.
    class LoginEvent : WebErrorEvent
    {
        public LoginEvent(string message)
            : base("Central Automation estimator sign-in: " + message, "LoginPage", WebEventCodes.WebExtendedBase + 2, new InvalidOperationException(message)) { }
    }
#endif
}
