# DOI KHOA PANCAKE (anh Hai 03/12/2026): anh copy khoa moi vao clipboard -> Claude chay:
#   powershell -ExecutionPolicy Bypass -File scripts\doi-khoa-pancake.ps1            (lay tu clipboard)
#   powershell -ExecutionPolicy Bypass -File scripts\doi-khoa-pancake.ps1 -TuFile    (lay khoa dang co trong supabase-keys.local.txt)
# Lam: kiem dang JWT + goi thu Pancake -> ghi Supabase Vault 'pancake_session_token' (cac job GitHub doc qua ham mkt_khoa_pancake)
#      -> secret Edge PANCAKE_SESSION_TOKEN (pancake-note) -> file khoa may. KHONG in khoa ra man hinh. Monsieur Claude.
param([switch]$TuFile)
$ErrorActionPreference = 'Stop'
$goc = Split-Path -Parent $PSScriptRoot
$f = Join-Path $goc 'supabase-keys.local.txt'
$REF = 'bcrpxfvvjsjpvbksqzls'
$txt = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8)
$re = [regex]'(PANCAKE_SESSION_TOKEN[^\n]*\n\s*)(eyJ[A-Za-z0-9._\-]+)'
if ($TuFile) { $tok = $re.Match($txt).Groups[2].Value } else { $tok = (Get-Clipboard -Raw); if ($tok) { $tok = $tok.Trim() } }
if (-not ($tok -match '^eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$')) { Write-Output 'LOI: khong phai khoa Pancake (JWT)'; exit 1 }
$b = $tok.Split('.')[1].Replace('-','+').Replace('_','/'); while ($b.Length % 4) { $b += '=' }
$j = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) | ConvertFrom-Json
$vn = [TimeSpan]::FromHours(7)
Write-Output ('khoa: cap ' + [DateTimeOffset]::FromUnixTimeSeconds([int64]$j.iat).ToOffset($vn).ToString('dd/MM/yyyy HH:mm') + ', het han ' + [DateTimeOffset]::FromUnixTimeSeconds([int64]$j.exp).ToOffset($vn).ToString('dd/MM/yyyy HH:mm') + ' (gio VN)')
$r = Invoke-RestMethod -Uri ('https://pos.pages.fm/api/v1/shops/1943052948/orders?page=1&page_size=1&access_token=' + $tok) -TimeoutSec 30
if (-not $r.success) { Write-Output 'LOI: Pancake khong nhan khoa nay'; exit 1 }
Write-Output 'goi thu Pancake: OK'
$mg = ([regex]::Match($txt, 'SUPABASE_ACCESS_TOKEN[^\n]*?(sbp_[A-Za-z0-9]+)')).Groups[1].Value
if (-not $mg) { $mg = ([regex]::Match($txt, 'SUPABASE_ACCESS_TOKEN[^\n]*\n\s*(sbp_[A-Za-z0-9]+)')).Groups[1].Value }
$H = @{ Authorization = 'Bearer ' + $mg }
# 1) Vault
$sql = "do `$`$ declare v uuid; begin select id into v from vault.secrets where name = 'pancake_session_token'; " +
       "if v is null then perform vault.create_secret('$tok', 'pancake_session_token', 'Khoa Pancake POS cho job GitHub (mkt_khoa_pancake), doi bang scripts/doi-khoa-pancake.ps1'); " +
       "else perform vault.update_secret(v, '$tok'); end if; end `$`$;"
Invoke-RestMethod -Method Post -Uri "https://api.supabase.com/v1/projects/$REF/database/query" -Headers $H -ContentType 'application/json' -Body (ConvertTo-Json -Compress @{ query = $sql }) | Out-Null
# 2) Edge secret
$body = ConvertTo-Json -Compress @(@{ name = 'PANCAKE_SESSION_TOKEN'; value = $tok })
Invoke-RestMethod -Method Post -Uri "https://api.supabase.com/v1/projects/$REF/secrets" -Headers $H -ContentType 'application/json' -Body $body | Out-Null
# 3) file khoa may
if (-not $TuFile) {
  $bytes = [IO.File]::ReadAllBytes($f); $bom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
  $txt2 = $re.Replace($txt, { param($m) $m.Groups[1].Value + $tok }, 1)
  [IO.File]::WriteAllText($f, $txt2, (New-Object Text.UTF8Encoding($bom)))
}
# Kiem lai: doc tu ham mkt_khoa_pancake bang khoa service_role (dung duong cua job GitHub)
$sr = ([regex]::Match($txt, 'SERVICE_ROLE_KEY:\s*(eyJ[A-Za-z0-9._\-]+)')).Groups[1].Value
$doc = Invoke-RestMethod -Method Post -Uri "https://$REF.supabase.co/rest/v1/rpc/mkt_khoa_pancake" -Headers @{ apikey = $sr; Authorization = 'Bearer ' + $sr } -ContentType 'application/json' -Body '{}'
$sha = { param($s) [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($s))).Replace('-','').ToLower() }
$ds = Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$REF/secrets" -Headers $H
$edge = ($ds | Where-Object { $_.name -eq 'PANCAKE_SESSION_TOKEN' }).value
Write-Output ('Vault (job GitHub doc): ' + ($doc -eq $tok) + ' | Edge pancake-note: ' + ($edge -eq (& $sha $tok)) + ' | file may: ' + ([IO.File]::ReadAllText($f, [Text.Encoding]::UTF8).Contains($tok)))
