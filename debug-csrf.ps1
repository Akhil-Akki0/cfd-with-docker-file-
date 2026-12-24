$r = Invoke-WebRequest -Uri "http://127.0.0.1:3000/api/auth/login" -Method POST -ContentType "application/json" -Body (@{email="operator@cfd.local"; password="UserCFD@2026#Secure"} | ConvertTo-Json) -UseBasicParsing
Write-Host "Response Headers:"
$r.Headers
Write-Host "Response Content:"
$r.Content
$token = ($r.Content | ConvertFrom-Json).accessToken
Write-Host "Access Token: $token"
$csrfCookie = $r.Headers["Set-Cookie"]
Write-Host "CSRF Cookie Header: $csrfCookie"
$parts = $csrfCookie -split 'cfd_csrf_token='
Write-Host "Parts count: $($parts.Count)"
if ($parts.Count -gt 1) {
    $tokenPart = $parts[1]
    Write-Host "Token part: $tokenPart"
    $csrfToken = ($tokenPart -split ';')[0]
    Write-Host "CSRF Token: $csrfToken"
} else {
    Write-Host "Could not parse CSRF token"
}