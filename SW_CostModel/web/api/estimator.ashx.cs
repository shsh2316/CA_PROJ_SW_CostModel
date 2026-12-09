using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web;
using System.Web.Management;

/// <summary>
/// JSON API for the estimator page. One URL, the action is a query parameter:
///   GET  api/estimator.ashx?action=init           signed-in user, masters and register
///   GET  api/estimator.ashx?action=projects[&sig=...][&lite=1]   ({ unchanged: true } when the register is the same as the signature; lite: without the estimates, with their benefits)
///   POST api/estimator.ashx?action=saveMaster     { key, doc }                                   admins only
///   POST api/estimator.ashx?action=submitProject  { id?, entry, reply? }
///   POST api/estimator.ashx?action=verifyProject  { id, updated, costing, adjustedValue?, comment? } admins only
///   POST api/estimator.ashx?action=recalcProject { id, updated, costing }                        admins only: new figures and estimate from the current masters
///   POST api/estimator.ashx?action=sendBack       { id, updated, comment }                       admins only
/// People who are not admins never receive prices, rates or cost figures.
///   POST api/estimator.ashx?action=deleteProject  { id }
///   GET  api/estimator.ashx?action=capacity       team capacity by year: hours available and booked
///   POST api/estimator.ashx?action=checkCapacity  { id?, entry }  hours an entry would use, by year, and whether it goes over
///   submitProject refuses with 409 over_capacity when an entry would go over; an admin may send { capacityReason } to save it anyway.
/// Errors come back as { error: { code, message } } with an HTTP error status.
/// The code is compiled by IIS on first use (App_Code); nothing to build or install.
/// </summary>
public class EstimatorApi : IHttpHandler
{
    public bool IsReusable { get { return true; } }

    public void ProcessRequest(HttpContext ctx)
    {
        HttpResponse res = ctx.Response;
        res.ContentType = "application/json";
        res.ContentEncoding = Encoding.UTF8;
        res.Cache.SetCacheability(HttpCacheability.NoCache);
        res.Cache.SetNoStore();
        res.TrySkipIisCustomErrors = true;

        object result;
        try
        {
            result = Handle(ctx);
        }
        catch (ApiException ex)
        {
            res.StatusCode = ex.Status;
            if (ex.Status >= 500) Log(ex);
            result = Error(ex.Code, ex.Message);
        }
        catch (Exception ex)
        {
            res.StatusCode = 500;
            Log(ex);
            result = Error("server_error", ctx.Request.IsLocal ? ex.ToString()
                : "Server error. The details are in the Windows Application event log on the web server.");
        }
        res.Write(Json.Serializer().Serialize(result));
    }

    static object Handle(HttpContext ctx)
    {
        HttpRequest req = ctx.Request;
        string action = (req.QueryString["action"] ?? "").Trim();
        bool post = req.HttpMethod == "POST";
        if (!post && req.HttpMethod != "GET") throw new ApiException(405, "method_not_allowed", "Use GET or POST.");

        IDictionary<string, object> body = null;
        if (post)
        {
            // A custom header cannot be sent cross-site without CORS, which this API does not allow,
            // so another site cannot make a signed-in user's browser post here.
            if (req.Headers["X-Requested-With"] != "XMLHttpRequest")
                throw new ApiException(403, "forbidden", "Missing X-Requested-With header.");
            body = ReadBody(req);
        }

        CurrentUser user = CurrentUser.Load(ctx);
        switch (action + (post ? ":POST" : ":GET"))
        {
            case "init:GET":
                return new Dictionary<string, object>
                {
                    { "me", Me(user) },
                    { "masters", MasterRepository.Load(user.IsAdmin) },
                    { "register", ProjectRepository.ListWithSignature(user) }
                };
            case "projects:GET":
            {
                // The page polls every minute. When nothing changed since its copy (same signature), answer in a few bytes instead of the whole register.
                string sig = ProjectRepository.Signature(user);
                // lite=1 (dashboard): the entries without each saved estimate, which is most of the size
                bool lite = req.QueryString["lite"] == "1";
                if (lite && !user.IsDashboardAdmin) throw new ApiException(403, "forbidden", "Only the administrator can open the dashboard.");
                if (!lite && req.QueryString["sig"] == sig) return new Dictionary<string, object> { { "unchanged", true }, { "sig", sig } };
                Dictionary<string, object> reg = ProjectRepository.ListWithSignature(user, sig, !lite);
                if (lite)
                {
                    reg["me"] = Me(user);   // the dashboard needs to know whether this person sees costs
                    reg["valueCats"] = ProjectRepository.ValueCategories();
                }
                return reg;
            }
            case "saveMaster:POST":
                user.RequireAdmin("Only admins can change masters.");
                MasterRepository.Save(user, Json.Text(body, "key", 10), Json.Obj(body, "doc"));
                return Ok(null);
            case "submitProject:POST":
                return Ok(ProjectRepository.Submit(user, body));
            case "capacity:GET":
                return CapacityRepository.Summary(user);
            case "checkCapacity:POST":
            {
                // what an entry would use, before it is submitted (hours only, no costs)
                user.RequireSignIn();
                IDictionary<string, object> entry = Json.Obj(body, "entry");
                if (entry == null) throw new ApiException(400, "bad_request", "The entry is missing.");
                // the entry's own saved version (being edited, or a resubmission of your own entry) is not counted twice
                string id = Json.Text(body, "id", 200), key = Json.Text(entry, "key", 100);
                if (String.IsNullOrEmpty(id) && !String.IsNullOrEmpty(key)) id = ProjectRepository.OwnId(user, key);
                return CapacityRepository.Preview(CapacityRepository.FromEntry(entry, id));
            }
            case "verifyProject:POST":
                ProjectRepository.Verify(user, body);
                return Ok(null);
            case "recalcProject:POST":
                ProjectRepository.Recalc(user, body);
                return Ok(null);
            case "sendBack:POST":
                ProjectRepository.SendBack(user, body);
                return Ok(null);
            case "deleteProject:POST":
                ProjectRepository.Delete(user, body);
                return Ok(null);
            default:
                throw new ApiException(404, "not_found", "Unknown action '" + action + "'.");
        }
    }

    static IDictionary<string, object> ReadBody(HttpRequest req)
    {
        string text;
        using (var reader = new StreamReader(req.InputStream, Encoding.UTF8))
            text = reader.ReadToEnd();
        object parsed;
        try { parsed = Json.Serializer().DeserializeObject(text); }
        catch (Exception) { throw new ApiException(400, "bad_request", "The request body is not valid JSON."); }
        var body = parsed as IDictionary<string, object>;
        if (body == null) throw new ApiException(400, "bad_request", "The request body must be a JSON object.");
        return body;
    }

    static object Me(CurrentUser user)
    {
        return new Dictionary<string, object>
        {
            { "id", user.Login },
            { "name", user.DisplayName },
            { "isAdmin", user.IsAdmin },
            { "selfVerify", user.CanSelfVerify }
        };
    }

    static object Ok(string id)
    {
        var r = new Dictionary<string, object> { { "ok", true } };
        if (id != null) r["id"] = id;
        return r;
    }

    static object Error(string code, string message)
    {
        return new Dictionary<string, object> { { "error", new Dictionary<string, object> { { "code", code }, { "message", message } } } };
    }

    /// <summary>Writes the error to the Windows Application event log through ASP.NET health monitoring.</summary>
    static void Log(Exception ex)
    {
#if !__MonoCS__
        try { new ApiErrorEvent(ex).Raise(); }
        catch (Exception) { }
#endif
    }

#if !__MonoCS__
    // Not in Mono, which is only used for testing off Windows.
    class ApiErrorEvent : WebErrorEvent
    {
        public ApiErrorEvent(Exception ex)
            : base("Central Automation estimator API error: " + ex.Message, "EstimatorApi", WebEventCodes.WebExtendedBase + 1, ex) { }
    }
#endif
}
