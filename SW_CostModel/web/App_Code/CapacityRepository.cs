using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;

/// <summary>
/// Team capacity: the in-house hours registered in the register must fit the hours the team has.
/// Capacity of a year = (employees × hours a day + people working extra time × extra hours a day) × working days a year,
/// times the share of time for projects when that option is on (Team capacity master; headcount by year in dbo.SwCapacityPeriod).
/// The year is a financial year (April to March) or a calendar year, as the master says.
/// An entry uses: its development person-days × 8 hours, spread over its start and end dates (no dates: over its financial year),
/// and after its end its yearly support (AMC) days × 8 hours for each year of ownership.
/// The check is off until the master has a number of employees.
/// </summary>
public static class CapacityRepository
{
    public const decimal HoursPerPersonDay = 8m;   // a person-day in an estimate
    static readonly Regex PeriodKey = new Regex(@"^(FY\d{4}-\d{2}|CY\d{4})$");
    static readonly Regex FinYear = new Regex(@"^(\d{4})-\d{2}$");

    public sealed class Settings
    {
        public bool Calendar, ShareOn;
        public decimal Employees, HoursDay = 8, ExtraPeople, ExtraHours, WorkDays = 240, SharePct = 100;
        public readonly Dictionary<string, decimal[]> Years = new Dictionary<string, decimal[]>(StringComparer.OrdinalIgnoreCase);
        public bool On { get { return Employees > 0 || Years.Count > 0; } }
    }

    /// <summary>One register entry, as far as capacity is concerned.</summary>
    public sealed class Work
    {
        public string Id, Fy;
        public decimal PersonDays, SupportDays;
        public int SupportYears;
        public DateTime? Start, End;
    }

    /* ---------- settings ---------- */

    public static Settings LoadSettings()
    {
        var s = new Settings();
        foreach (DataRow r in Db.Select("SELECT SettingKey, ValueCA FROM dbo.SwSetting WHERE SettingKey LIKE 'cap.%'").Rows)
        {
            decimal v = Db.Dec(r, "ValueCA") ?? 0;
            switch (Db.Str(r, "SettingKey"))
            {
                case "cap.employees": s.Employees = v; break;
                case "cap.hoursDay": s.HoursDay = v; break;
                case "cap.extraPeople": s.ExtraPeople = v; break;
                case "cap.extraHours": s.ExtraHours = v; break;
                case "cap.workDays": s.WorkDays = v; break;
                case "cap.calendar": s.Calendar = v != 0; break;
                case "cap.shareOn": s.ShareOn = v != 0; break;
                case "cap.sharePct": s.SharePct = v; break;
            }
        }
        foreach (DataRow r in Db.Select("SELECT PeriodKey, Employees, ExtraTimeEmployees FROM dbo.SwCapacityPeriod").Rows)
            s.Years[Db.Str(r, "PeriodKey")] = new[] { Convert.ToDecimal(r["Employees"]), Convert.ToDecimal(r["ExtraTimeEmployees"]) };
        return s;
    }

    /// <summary>Hours available for registered projects in one year.</summary>
    public static decimal CapacityHours(Settings s, string period)
    {
        decimal[] y;
        decimal employees = s.Employees, extra = s.ExtraPeople;
        if (s.Years.TryGetValue(period, out y)) { employees = y[0]; extra = y[1]; }
        decimal hours = (employees * s.HoursDay + extra * s.ExtraHours) * s.WorkDays;
        if (s.ShareOn) hours = hours * Math.Max(0, Math.Min(100, s.SharePct)) / 100m;
        return Math.Round(hours, 1);
    }

    /* ---------- years ---------- */

    public static string PeriodOf(DateTime d, bool calendar)
    {
        if (calendar) return "CY" + d.Year.ToString(CultureInfo.InvariantCulture);
        int y = d.Month >= 4 ? d.Year : d.Year - 1;
        return "FY" + y.ToString(CultureInfo.InvariantCulture) + "-" + ((y + 1) % 100).ToString("00", CultureInfo.InvariantCulture);
    }

    public static string Label(string period)
    {
        return period.StartsWith("FY", StringComparison.Ordinal) ? "FY " + period.Substring(2) : period.Substring(2);
    }

    static DateTime PeriodEnd(DateTime d, bool calendar)
    {
        if (calendar) return new DateTime(d.Year, 12, 31);
        return new DateTime(d.Month >= 4 ? d.Year + 1 : d.Year, 3, 31);
    }

    static DateTime FyStart(DateTime d) { return new DateTime(d.Month >= 4 ? d.Year : d.Year - 1, 4, 1); }

    /// <summary>Adds hours spread evenly over the days from..to (both included), split at year boundaries.</summary>
    static void Spread(Dictionary<string, decimal> into, DateTime from, DateTime to, decimal hours, bool calendar)
    {
        if (hours <= 0) return;
        if (to < from) to = from;
        decimal total = (decimal)((to - from).Days + 1);
        DateTime cursor = from;
        while (cursor <= to)
        {
            DateTime end = PeriodEnd(cursor, calendar);
            if (end > to) end = to;
            string p = PeriodOf(cursor, calendar);
            decimal part = hours * ((end - cursor).Days + 1) / total;
            decimal have;
            into[p] = (into.TryGetValue(p, out have) ? have : 0) + part;
            cursor = end.AddDays(1);
        }
    }

    /// <summary>The hours one entry uses in each year.</summary>
    public static Dictionary<string, decimal> Allocate(Work w, bool calendar)
    {
        var a = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase);
        DateTime from, to;
        if (w.Start.HasValue && w.End.HasValue) { from = w.Start.Value; to = w.End.Value; }
        else if (w.Start.HasValue) { from = w.Start.Value; to = new DateTime(FyStart(from).Year + 1, 3, 31); }       // running: to the end of its financial year
        else if (w.End.HasValue) { to = w.End.Value; from = FyStart(to); }
        else
        {
            Match m = FinYear.Match(w.Fy ?? "");
            int y = m.Success ? Int32.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : DateTime.Today.Year;
            from = new DateTime(y, 4, 1); to = new DateTime(y + 1, 3, 31);
        }
        Spread(a, from, to, w.PersonDays * HoursPerPersonDay, calendar);
        if (w.SupportDays > 0 && w.SupportYears > 0)
        {
            DateTime s0 = to.AddDays(1);
            Spread(a, s0, s0.AddYears(w.SupportYears).AddDays(-1), w.SupportDays * HoursPerPersonDay * w.SupportYears, calendar);
        }
        return a;
    }

    static List<Work> ReadRegister()
    {
        var list = new List<Work>();
        foreach (DataRow r in Db.Select("SELECT RegisterId, FinYear, PersonDays, SupportDaysYearly, SupportYears, StartDate, EndDate FROM dbo.SwProjectRegister").Rows)
            list.Add(new Work
            {
                Id = Db.Str(r, "RegisterId"), Fy = Db.Str(r, "FinYear"),
                PersonDays = Db.Dec(r, "PersonDays") ?? 0, SupportDays = Db.Dec(r, "SupportDaysYearly") ?? 0,
                SupportYears = r["SupportYears"] == DBNull.Value ? 0 : Convert.ToInt32(r["SupportYears"]),
                Start = r["StartDate"] == DBNull.Value ? (DateTime?)null : (DateTime)r["StartDate"],
                End = r["EndDate"] == DBNull.Value ? (DateTime?)null : (DateTime)r["EndDate"]
            });
        return list;
    }

    static Dictionary<string, decimal> Booked(List<Work> all, string excludeId, bool calendar, out Dictionary<string, decimal> excluded)
    {
        var booked = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase);
        excluded = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase);
        foreach (Work w in all)
        {
            bool mine = excludeId != null && String.Equals(w.Id, excludeId, StringComparison.Ordinal);
            foreach (var kv in Allocate(w, calendar))
            {
                var target = mine ? excluded : booked;
                decimal have;
                target[kv.Key] = (target.TryGetValue(kv.Key, out have) ? have : 0) + kv.Value;
            }
        }
        return booked;
    }

    static decimal Get(Dictionary<string, decimal> d, string k) { decimal v; return d.TryGetValue(k, out v) ? v : 0; }

    /* ---------- for the pages ---------- */

    /// <summary>The settings and, for every year with registered work plus the current and next year, capacity and hours booked.</summary>
    public static Dictionary<string, object> Summary(CurrentUser user)
    {
        user.RequireSignIn();
        Settings s = LoadSettings();
        Dictionary<string, decimal> none;
        Dictionary<string, decimal> booked = Booked(ReadRegister(), null, s.Calendar, out none);
        var keys = new SortedSet<string>(booked.Keys, StringComparer.Ordinal);
        DateTime today = DateTime.Today;
        keys.Add(PeriodOf(today, s.Calendar));
        keys.Add(PeriodOf(today.AddYears(1), s.Calendar));
        var periods = new List<object>();
        foreach (string k in keys)
            periods.Add(new Dictionary<string, object> { { "key", k }, { "label", Label(k) }, { "capacity", CapacityHours(s, k) }, { "booked", Math.Round(Get(booked, k), 1) } });
        return new Dictionary<string, object> { { "on", s.On }, { "current", PeriodOf(today, s.Calendar) }, { "calendar", s.Calendar }, { "periods", periods } };
    }

    /// <summary>The work in a submitted entry (or a preview of one).</summary>
    public static Work FromEntry(IDictionary<string, object> e, string id)
    {
        return new Work
        {
            Id = id, Fy = Json.Text(e, "fy", 9),
            PersonDays = Json.Num(e, "personDays", 0, 99999999999m),
            SupportDays = Json.Num(e, "supportDaysYearly", 0, 99999999m),
            SupportYears = (int)Math.Round(Json.Num(e, "supportYears", 0, 50)),
            Start = DateArg(Json.Text(e, "start", 10)), End = DateArg(Json.Text(e, "end", 10))
        };
    }

    static DateTime? DateArg(string t)
    {
        DateTime d;
        return !String.IsNullOrEmpty(t) && DateTime.TryParseExact(t, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d) ? d : (DateTime?)null;
    }

    /// <summary>
    /// For each year the entry touches: capacity, hours booked by the other entries, the hours this entry needs, and whether it goes over.
    /// A year only counts as over when this entry needs more there than its saved version did: an edit that reduces effort is never blocked.
    /// </summary>
    public static Dictionary<string, object> Preview(Work w)
    {
        Settings s = LoadSettings();
        var periods = new List<object>();
        bool anyOver = false;
        if (s.On)
        {
            Dictionary<string, decimal> before;
            Dictionary<string, decimal> others = Booked(ReadRegister(), w.Id, s.Calendar, out before);
            var need = Allocate(w, s.Calendar);
            foreach (string k in new SortedSet<string>(need.Keys, StringComparer.Ordinal))
            {
                decimal cap = CapacityHours(s, k), o = Math.Round(Get(others, k), 1), n = Math.Round(need[k], 1), was = Math.Round(Get(before, k), 1);
                bool over = o + n > cap + 0.5m && n > was + 0.5m;
                anyOver |= over;
                periods.Add(new Dictionary<string, object> { { "key", k }, { "label", Label(k) }, { "capacity", cap }, { "booked", o }, { "need", n }, { "over", over },
                    { "overBy", Math.Max(0, Math.Round(o + n - cap, 1)) } });
            }
        }
        return new Dictionary<string, object> { { "on", s.On }, { "over", anyOver }, { "periods", periods } };
    }

    /// <summary>
    /// Refuses an entry that would take a year over the team's capacity (409 over_capacity), unless an admin gives a reason;
    /// returns the line to keep in the entry's history when it is saved over capacity, otherwise null.
    /// </summary>
    public static string Check(CurrentUser user, Work w, string overrideReason)
    {
        Dictionary<string, object> p = Preview(w);
        if (!(bool)p["over"]) return null;
        var parts = new List<string>();
        foreach (Dictionary<string, object> y in (List<object>)p["periods"])
        {
            if (!(bool)y["over"]) continue;
            parts.Add(y["label"] + ": " + H((decimal)y["capacity"]) + " available for projects, " + H((decimal)y["booked"]) + " already registered, this project needs " +
                H((decimal)y["need"]) + " (" + H((decimal)y["overBy"]) + " over)");
        }
        string detail = String.Join("; ", parts);
        overrideReason = (overrideReason ?? "").Trim();
        if (user.IsAdmin && overrideReason.Length >= 10)
            return "Saved over team capacity by " + user.DisplayName + ". " + detail + ". Reason: " + (overrideReason.Length > 300 ? overrideReason.Substring(0, 300) : overrideReason);
        throw new ApiException(409, "over_capacity", "Team capacity: " + detail + ". Reduce the effort or change the dates" +
            (user.IsAdmin ? ", or save it over capacity with a reason." : ", or ask an admin to save it over capacity."));
    }

    static string H(decimal hours) { return Math.Round(hours).ToString("N0", CultureInfo.GetCultureInfo("en-IN")) + " h"; }

    /* ---------- master: headcount by year ---------- */

    public static List<object> LoadYears()
    {
        var list = new List<object>();
        foreach (DataRow r in Db.Select("SELECT PeriodKey, Employees, ExtraTimeEmployees FROM dbo.SwCapacityPeriod ORDER BY PeriodKey").Rows)
            list.Add(new Dictionary<string, object> { { "period", Db.Str(r, "PeriodKey") }, { "employees", r["Employees"] }, { "extra", r["ExtraTimeEmployees"] } });
        return list;
    }

    /// <summary>Replaces the headcount-by-year rows with the list (when the master carries one).</summary>
    public static void SaveYears(Db.Batch batch, System.Collections.IList years)
    {
        if (years == null) return;
        batch.Add("DELETE dbo.SwCapacityPeriod");
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (object o in years)
        {
            var y = o as IDictionary<string, object>;
            string key = (Json.Text(y, "period", 12) ?? "").ToUpperInvariant();
            if (!PeriodKey.IsMatch(key) || !seen.Add(key)) continue;
            batch.Add("INSERT dbo.SwCapacityPeriod (PeriodKey, Employees, ExtraTimeEmployees) VALUES (@k, @e, @x)",
                "@k", key, "@e", (int)Math.Round(Json.Num(y, "employees", 0, 100000)), "@x", (int)Math.Round(Json.Num(y, "extra", 0, 100000)));
        }
    }
}
