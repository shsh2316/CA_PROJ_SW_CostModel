/* ==================================================================
   Central Automation - Estimate and Quotation
   09. Team capacity: support effort of existing entries, and a capacity report

   Run after 02 (which adds dbo.SwCapacityPeriod and the columns SupportDaysYearly / SupportYears) and 03 (capacity settings).
   1. Fills SupportDaysYearly and SupportYears for entries saved before these columns existed, from their saved estimate,
      with the same rule as the estimator: when the estimate has yearly support (AMC),
        support person-days a year = (support team: people x days a month x 12, or percent mode: AMC % of the development person-days)
                                     + change-request days + yearly deployment days,
      for the estimate's years of ownership. Entries that already have a value are left alone. Safe to run again.
   2. Prints the hours registered by financial year against the capacity in the Team capacity master. It is a first look only:
      the site spreads each entry over its dates (and over calendar years when the master says so); this report uses the
      financial year of each entry. Use it after a CSV import (script 05), which does not go through the site's capacity check.
   ================================================================== */

USE CA_PROJ_COST_MODEL;
GO
IF DB_NAME() <> N'CA_PROJ_COST_MODEL'
BEGIN
    RAISERROR('Not connected to CA_PROJ_COST_MODEL: nothing was changed.', 16, 1);
    SET NOEXEC ON;   -- skip the rest of the script
END
GO
IF COL_LENGTH('dbo.SwProjectRegister', 'SupportDaysYearly') IS NULL OR OBJECT_ID('dbo.SwCapacityPeriod') IS NULL
BEGIN
    RAISERROR('Run 02_create_tables.sql first: the capacity table and columns are missing. Nothing was changed.', 16, 1);
    SET NOEXEC ON;
END
GO
SET NOCOUNT ON;

/* 1. support effort from the saved estimates */
;WITH e AS (
    SELECT RegisterId, PersonDays,
           JSON_VALUE(EstimateJson, '$.model')            AS Model,
           JSON_VALUE(EstimateJson, '$.need.amc')         AS NeedAmc,
           JSON_VALUE(EstimateJson, '$.amc.on')           AS AmcOn,
           JSON_VALUE(EstimateJson, '$.amc.mode')         AS Mode,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.pct')          AS DECIMAL(9,2)) AS Pct,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.people')       AS DECIMAL(9,2)) AS People,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.daysPerMonth') AS DECIMAL(9,2)) AS DaysPerMonth,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.crDays')       AS DECIMAL(9,2)) AS CrDays,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.deployDays')   AS DECIMAL(9,2)) AS DeployDays,
           TRY_CAST(JSON_VALUE(EstimateJson, '$.amc.years')        AS DECIMAL(9,2)) AS Years
    FROM dbo.SwProjectRegister
    WHERE SupportDaysYearly IS NULL AND EstimateJson IS NOT NULL AND ISJSON(EstimateJson) = 1
), s AS (
    SELECT RegisterId,
           CASE WHEN (CASE WHEN Model IS NOT NULL THEN CASE WHEN Model = 'yearly' THEN 1 ELSE 0 END
                           ELSE CASE WHEN ISNULL(NeedAmc, 'true') <> 'false' AND ISNULL(AmcOn, 'true') <> 'false' THEN 1 ELSE 0 END END) = 1
                     AND ISNULL(AmcOn, 'true') <> 'false'
                THEN CASE WHEN Mode = 'team' THEN ISNULL(People, 0) * ISNULL(DaysPerMonth, 0) * 12
                          ELSE ISNULL(PersonDays, 0) * ISNULL(Pct, 0) / 100 END
                     + ISNULL(CrDays, 0) + ISNULL(DeployDays, 0)
                ELSE 0 END AS SupportDays,
           CASE WHEN ROUND(ISNULL(Years, 1), 0) < 1 THEN 1 ELSE CAST(ROUND(ISNULL(Years, 1), 0) AS INT) END AS SupportYears
    FROM e
)
UPDATE r SET SupportDaysYearly = ROUND(s.SupportDays, 1), SupportYears = s.SupportYears
FROM dbo.SwProjectRegister r JOIN s ON s.RegisterId = r.RegisterId;
PRINT CONCAT('Support effort filled for ', @@ROWCOUNT, ' entries.');

/* 2. capacity report by financial year */
DECLARE @emp DECIMAL(12,2), @hrs DECIMAL(12,2), @xp DECIMAL(12,2), @xh DECIMAL(12,2), @days DECIMAL(12,2), @shareOn DECIMAL(12,2), @share DECIMAL(12,2);
SELECT @emp = MAX(CASE WHEN SettingKey = 'cap.employees' THEN ValueCA END), @hrs = MAX(CASE WHEN SettingKey = 'cap.hoursDay' THEN ValueCA END),
       @xp = MAX(CASE WHEN SettingKey = 'cap.extraPeople' THEN ValueCA END), @xh = MAX(CASE WHEN SettingKey = 'cap.extraHours' THEN ValueCA END),
       @days = MAX(CASE WHEN SettingKey = 'cap.workDays' THEN ValueCA END), @shareOn = MAX(CASE WHEN SettingKey = 'cap.shareOn' THEN ValueCA END),
       @share = MAX(CASE WHEN SettingKey = 'cap.sharePct' THEN ValueCA END)
FROM dbo.SwSetting WHERE SettingKey LIKE 'cap.%';
IF ISNULL(@emp, 0) = 0 AND NOT EXISTS (SELECT 1 FROM dbo.SwCapacityPeriod)
    PRINT 'Team capacity is off: enter the number of employees in Masters > Manpower > Team capacity.';

SELECT 'FY' + r.FinYear AS PeriodKey,
       COUNT(*) AS Entries,
       SUM(ISNULL(r.PersonDays, 0)) * 8 AS DevelopmentHours,
       (ISNULL(p.Employees, @emp) * ISNULL(@hrs, 8) + ISNULL(p.ExtraTimeEmployees, @xp) * ISNULL(@xh, 0)) * ISNULL(@days, 240)
         * CASE WHEN ISNULL(@shareOn, 0) = 1 THEN ISNULL(@share, 100) / 100 ELSE 1 END AS CapacityHours
FROM dbo.SwProjectRegister r
LEFT JOIN dbo.SwCapacityPeriod p ON p.PeriodKey = 'FY' + r.FinYear
GROUP BY r.FinYear, p.Employees, p.ExtraTimeEmployees
ORDER BY r.FinYear;
GO
SET NOEXEC OFF;
GO
