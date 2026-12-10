<%@ Page Language="C#" AutoEventWireup="true" CodeBehind="ldapcheck.aspx.cs" Inherits="LdapCheckPage" ValidateRequest="false" EnableViewState="false" EnableSessionState="false" %>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Sign-in service check</title>
    <link rel="icon" href="data:,">
    <style>
        body{margin:0;padding:24px 16px;font:15px/1.5 "Segoe UI",system-ui,sans-serif;color:#15222A;background:#f5f6f7}
        main{max-width:960px;margin:0 auto}
        h1{font-size:22px;margin:0 0 4px}
        .sub{color:#5b6770;margin:0 0 18px}
        section{background:#fff;border:1px solid #dde1e4;border-radius:6px;padding:14px 16px;margin-bottom:14px}
        h2{font-size:16px;margin:0 0 8px}
        table{border-collapse:collapse;width:100%}
        td{padding:4px 8px 4px 0;vertical-align:top;border-top:1px solid #eef0f2;word-break:break-word}
        td:first-child{width:200px;color:#5b6770}
        .ok{color:#17703a;font-weight:600}
        .bad{color:#b3261e;font-weight:600}
        .muted{color:#5b6770}
        code,pre{font-family:Consolas,monospace;font-size:13px}
        pre{white-space:pre-wrap;word-break:break-word;background:#f5f6f7;padding:8px;border-radius:4px;margin:6px 0 0}
        form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
        input{padding:6px 8px;border:1px solid #b9c0c5;border-radius:4px;font:inherit;min-width:180px}
        button{padding:6px 14px;border:0;border-radius:4px;background:#b3261e;color:#fff;font:inherit;cursor:pointer}
    </style>
</head>
<body>
<main>
    <h1>Sign-in service check</h1>
    <p class="sub">Opens only on the IIS server itself. It checks each step from this site to the LDAP sign-in service, with the settings in <code>Web.config</code>.</p>
    <%= ResultHtml %>
    <section>
        <h2>Try a user ID</h2>
        <form method="post" autocomplete="off">
            <input type="text" name="user" placeholder="User ID" maxlength="100" value="<%: UserValue %>">
            <input type="password" name="password" placeholder="Password (optional)" autocomplete="off">
            <button type="submit">Check</button>
        </form>
        <p class="muted">With a user ID only, the page asks the service for that person's details (no password needed). With a password too, it
            also tries the sign-in. The password is not shown, stored or logged, and a wrong one here does not lock anyone out.</p>
    </section>
</main>
</body>
</html>
