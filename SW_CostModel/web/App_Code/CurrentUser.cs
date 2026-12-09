using System;
using System.Data;
using System.Security.Principal;
using System.Web;

/// <summary>
/// The person calling the API: the user ID signed in through LDAP and checked by LoginModule.
/// Each person is added to dbo.SwAppUser on first use (with the name, email and SAP ID the LDAP service gives, see Record);
/// set IsAdmin = 1 there to let them see costs, change masters, upload Excel workbooks and verify entries.
/// The user IDs in appSettings AdminUsers are always admins, so the first admin can sign in before anyone is marked.
/// </summary>
public sealed class CurrentUser
{
    public string Login { get; private set; }          // DOMAIN\username, null when anonymous
    public string DisplayName { get; private set; }
    public bool IsAdmin { get; private set; }
    public bool CanSelfVerify { get; private set; }    // may verify an entry they submitted themselves (shared login)
    public bool IsDashboardAdmin { get; private set; } // signed in as the dashboard administrator (LoginModule): the only one who opens the Dashboard

    public bool IsSignedIn { get { return !String.IsNullOrEmpty(Login); } }

    /// <summary>Anonymous callers need no database. Throws ApiException when the database cannot be read.</summary>
    public static CurrentUser Load(HttpContext ctx)
    {
        var u = new CurrentUser();
        IPrincipal p = ctx.User;
        if (p == null || p.Identity == null || !p.Identity.IsAuthenticated || String.IsNullOrEmpty(p.Identity.Name))
            return u;

        string login = p.Identity.Name;
        u.Login = login.Length > 200 ? login.Substring(0, 200) : login;
        u.DisplayName = ShortName(u.Login);

        string who = Db.Quote(u.Login);
        string sql =
            "MERGE dbo.SwAppUser WITH (HOLDLOCK) AS t " +
            "USING (SELECT " + who + " AS UserLogin) AS s ON t.UserLogin = s.UserLogin " +
            "WHEN MATCHED AND t.LastSeenAt < DATEADD(HOUR, -1, SYSUTCDATETIME()) THEN UPDATE SET LastSeenAt = SYSUTCDATETIME() " +
            "WHEN NOT MATCHED THEN INSERT (UserLogin, DisplayName) VALUES (" + who + ", " + Db.Quote(u.DisplayName) + "); " +
            "SELECT DisplayName, IsAdmin FROM dbo.SwAppUser WHERE UserLogin = " + who + ";";
        DataTable dt = Db.Select(sql);
        if (dt.Rows.Count > 0)
        {
            DataRow r = dt.Rows[0];
            u.DisplayName = Db.Str(r, "DisplayName") ?? u.DisplayName;
            u.IsAdmin = r["IsAdmin"] != DBNull.Value && Convert.ToBoolean(r["IsAdmin"]);
        }
        if (LoginModule.IsConfiguredAdmin(u.Login)) u.IsAdmin = true;
        u.CanSelfVerify = LoginModule.AllowSelfVerification;
        u.IsDashboardAdmin = p.Identity.AuthenticationType == LoginModule.AuthType && p.IsInRole(LoginModule.DashboardRole);
        return u;
    }

    /// <summary>Keeps a person's name, email and SAP ID from the LDAP service in dbo.SwAppUser at each sign-in (info may be null).</summary>
    public static void Record(string login, LdapClient.UserInfo info)
    {
        string name = info != null && !String.IsNullOrWhiteSpace(info.FullName) ? info.FullName.Trim() : null;
        if (name != null && name.Length > 200) name = name.Substring(0, 200);
        string email = info != null && !String.IsNullOrWhiteSpace(info.Email) ? Clip(info.Email, 200) : null;
        string sap = info != null && !String.IsNullOrWhiteSpace(info.SapId) ? Clip(info.SapId, 50) : null;
        new Db.Batch()
            .Add("MERGE dbo.SwAppUser WITH (HOLDLOCK) AS t USING (SELECT @u AS UserLogin) AS s ON t.UserLogin = s.UserLogin " +
                 "WHEN MATCHED THEN UPDATE SET DisplayName = COALESCE(@n, t.DisplayName), Email = COALESCE(@e, t.Email), SapId = COALESCE(@sap, t.SapId), LastSeenAt = SYSUTCDATETIME() " +
                 "WHEN NOT MATCHED THEN INSERT (UserLogin, DisplayName, Email, SapId) VALUES (@u, COALESCE(@n, @u), @e, @sap);",
                 "@u", login, "@n", name, "@e", email, "@sap", sap)
            .Commit(503, "database_unavailable", "Your details could not be saved.");
    }

    static string Clip(string s, int n) { s = s.Trim(); return s.Length > n ? s.Substring(0, n) : s; }

    /// <summary>DOMAIN\jdoe -> jdoe</summary>
    public static string ShortName(string login)
    {
        if (String.IsNullOrEmpty(login)) return login;
        int i = login.LastIndexOf('\\');
        return i >= 0 ? login.Substring(i + 1) : login;
    }

    public bool Is(string login)
    {
        return IsSignedIn && String.Equals(Login, login, StringComparison.OrdinalIgnoreCase);
    }

    public void RequireSignIn()
    {
        if (!IsSignedIn)
            throw new ApiException(401, "unauthenticated", "Sign in to do this.");
    }

    public void RequireAdmin(string message)
    {
        RequireSignIn();
        if (!IsAdmin) throw new ApiException(403, "forbidden", message);
    }
}
