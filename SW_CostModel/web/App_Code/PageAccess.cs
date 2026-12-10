using System;
using System.Text;
using System.Web;

/// <summary>
/// Who may see which page, for the .aspx pages (the API checks the same through CurrentUser).
/// Normal users: Registration (project_registry.aspx, with their own entries) and Report. Admins: everything
/// (Masters, Approval, Print, Excel upload, Dashboard). The person is looked up once per request.
/// When the database cannot be read the role is unknown: the menu then shows every link (the estimator works as a
/// calculator without the database, and every server call still checks the person).
/// </summary>
public static class PageAccess
{
    const string Key = "PageAccess.User";

    /// <summary>The signed-in person, or null when the database cannot be read.</summary>
    public static CurrentUser User(HttpContext ctx)
    {
        if (ctx.Items.Contains(Key)) return ctx.Items[Key] as CurrentUser;
        CurrentUser u = null;
        try { u = CurrentUser.Load(ctx); }
        catch (ApiException) { }
        ctx.Items[Key] = u;
        return u;
    }

    /// <summary>Known to be an admin.</summary>
    public static bool IsAdmin(HttpContext ctx)
    {
        CurrentUser u = User(ctx);
        return u != null && u.IsAdmin;
    }

    /// <summary>Show the admin pages in the menu: an admin, or the role cannot be known (database down).</summary>
    public static bool ShowAdmin(HttpContext ctx)
    {
        CurrentUser u = User(ctx);
        return u == null || u.IsAdmin;
    }

    /// <summary>
    /// The page menu of the report, upload and dashboard pages. current: "report", "upload" or "dashboard".
    /// (The estimator page draws its own, with buttons for its inner pages.)
    /// </summary>
    public static string Nav(HttpContext ctx, string current)
    {
        bool admin = ShowAdmin(ctx);
        var sb = new StringBuilder("<nav class=\"pnav\" aria-label=\"Pages\">");
        Link(sb, "project_registry.aspx", admin ? "Estimator" : "Registration", false);
        if (admin) Link(sb, "project_upload.aspx", "Excel upload", current == "upload");
        Link(sb, "project_report.aspx", "Report", current == "report");
        if (admin) Link(sb, "project_dashboard.aspx", "Dashboard", current == "dashboard");
        Link(sb, VirtualPathUtility.ToAbsolute(LoginModule.LoginPath) + "?logout=1", "Sign out", false);
        return sb.Append("</nav>").ToString();
    }

    static void Link(StringBuilder sb, string href, string text, bool isCurrent)
    {
        sb.Append("<a href=\"").Append(HttpUtility.HtmlAttributeEncode(href)).Append('"')
          .Append(isCurrent ? " aria-current=\"page\"" : "").Append('>').Append(HttpUtility.HtmlEncode(text)).Append("</a>");
    }

    /// <summary>Sends a person who is not an admin to the Registration page. Returns true when it did.</summary>
    public static bool SendNonAdminAway(System.Web.UI.Page page)
    {
        HttpContext ctx = HttpContext.Current;
        if (ShowAdmin(ctx)) return false;
        page.Response.Redirect(page.ResolveUrl("~/SW_CostModel/web/project_registry.aspx"), false);
        page.Visible = false;   // nothing of the page is sent with the redirect
        ctx.ApplicationInstance.CompleteRequest();
        return true;
    }
}
