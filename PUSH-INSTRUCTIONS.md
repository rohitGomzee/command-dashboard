# GitHub Push - Action Required

GitHub blocked the push due to secret scanning. You need to allow these tokens.

## Steps

1. **Allow Vercel Token:**
   https://github.com/rohitGomzee/command-dashboard/security/secret-scanning/unblock-secret/3F24GmWjhQasco98xPEvkjgIEsd

2. **Allow GitHub Token:**
   https://github.com/rohitGomzee/command-dashboard/security/secret-scanning/unblock-secret/3F24GmBCYbU2joJHngP3V9mPRUz

3. **Then push manually:**
   ```powershell
   cd C:\Users\Rohit\.openclaw\workspace\unified-dashboard
   C:\Users\Rohit\AppData\Local\OpenClaw\deps\portable-git\mingw64\bin\git.exe push -u origin master
   ```

## Alternative: Force Push After History Cleanup

If you prefer not to allow the tokens, run this to rewrite history:

```powershell
cd C:\Users\Rohit\.openclaw\workspace\unified-dashboard
$git = "C:\Users\Rohit\AppData\Local\OpenClaw\deps\portable-git\mingw64\bin\git.exe"
& $git filter-branch --force --index-filter "git rm --cached --ignore-unmatch GITHUB-SETUP.md push-to-github.ps1 scripts/generate-with-v0-simple.ps1" --prune-empty --tag-name-filter cat -- --all
& $git push --force -u origin master
```

⚠️ This rewrites history - only do this before anyone else clones the repo.

---

**Repo URL:** https://github.com/rohitGomzee/command-dashboard
