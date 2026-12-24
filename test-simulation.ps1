$r = Invoke-WebRequest -Uri "http://127.0.0.1:3000/api/auth/login" -Method POST -ContentType "application/json" -Body (@{email="operator@cfd.local"; password="UserCFD@2026#Secure"} | ConvertTo-Json) -UseBasicParsing
$token = ($r.Content | ConvertFrom-Json).accessToken
$csrfCookie = $r.Headers["Set-Cookie"]
$parts = $csrfCookie -split 'cfd_csrf_token='
$tokenPart = $parts[1]
$csrfToken = ($tokenPart -split ';')[0]
$header = @{Authorization="Bearer $token"; "X-CSRF-Token"=$csrfToken}
$json = '{"caseId":"test-case-123","config":{"inletVelocity":25,"simulationMode":"aerodynamic_roughness","solver":"simpleFoam","fluid":{"presetId":"air_20c","density":1.225,"viscosity":1.5e-5,"temperature":293.15},"mesh":{"resolution":"coarse","estimatedCells":50000},"solverSettings":{"maxIterations":100,"convergenceTolerance":1e-4}}}'
$resp = Invoke-WebRequest -Uri "http://127.0.0.1:3000/api/run-simulation" -Method POST -Headers $header -ContentType "application/json" -Body $json -UseBasicParsing
$resp.Content