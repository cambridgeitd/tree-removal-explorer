# Run this file to serve the prototype and original viewer locally.
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'Tree explorer: http://127.0.0.1:8765/explorer/'
python -m http.server 8765 --bind 127.0.0.1
