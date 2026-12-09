/* ==================================================================
   Central Automation - Estimate and Quotation
   06. Check that everything is in place

   Run after 01, 02 and 03. Safe to run again.
   People sign in with their company user ID (LDAP). Admins are the user IDs in
   AdminUsers (Web.config) or rows with IsAdmin = 1 in dbo.SwAppUser. Run this after the first sign-in: it lists the users
   the site has registered, and checks the masters, the pool account's rights and
   the register.
   ================================================================== */

USE CA_PROJ_COST_MODEL;   -- the database made in script 01 (if you used another name, change it here and in the check below)
GO
IF DB_NAME() <> N'CA_PROJ_COST_MODEL'
BEGIN
    RAISERROR('Not connected to CA_PROJ_COST_MODEL (the USE above failed): nothing was changed.', 16, 1);
    SET NOEXEC ON;   -- skip the rest of the script
END
GO
SET NOCOUNT ON;
GO

/* Checks */

-- a. Users the site has registered (one row per name typed at the login page)
SELECT UserLogin, DisplayName, IsAdmin, FirstSeenAt, LastSeenAt FROM dbo.SwAppUser ORDER BY IsAdmin DESC, UserLogin;

-- b. Masters are loaded (expect 5 levels, 8 value categories, rows in the others)
SELECT 'SwRateLevel' AS TableName, COUNT(*) AS NumRows FROM dbo.SwRateLevel
UNION ALL SELECT 'SwRole',          COUNT(*) FROM dbo.SwRole
UNION ALL SELECT 'SwHwPrice',       COUNT(*) FROM dbo.SwHwPrice
UNION ALL SELECT 'SwHwFactor',      COUNT(*) FROM dbo.SwHwFactor
UNION ALL SELECT 'SwGpu',           COUNT(*) FROM dbo.SwGpu
UNION ALL SELECT 'SwDbEngine',      COUNT(*) FROM dbo.SwDbEngine
UNION ALL SELECT 'SwOsOption',      COUNT(*) FROM dbo.SwOsOption
UNION ALL SELECT 'SwCatalogItem',   COUNT(*) FROM dbo.SwCatalogItem
UNION ALL SELECT 'SwValueCategory', COUNT(*) FROM dbo.SwValueCategory
UNION ALL SELECT 'SwSetting',       COUNT(*) FROM dbo.SwSetting;

-- c. The application pool account can read and write (expect db_datareader and db_datawriter)
SELECT m.name AS DatabaseUser, r.name AS RoleName
FROM sys.database_role_members rm
JOIN sys.database_principals r ON r.principal_id = rm.role_principal_id
JOIN sys.database_principals m ON m.principal_id = rm.member_principal_id
WHERE r.name IN (N'db_datareader', N'db_datawriter') AND m.name NOT IN (N'dbo')
ORDER BY m.name, r.name;

-- d. The register (empty on a new install)
SELECT Workflow, COUNT(*) AS Entries FROM dbo.SwProjectRegister GROUP BY Workflow;
GO
SET NOEXEC OFF;
