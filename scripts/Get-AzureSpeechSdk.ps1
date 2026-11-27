$ErrorActionPreference = 'Stop'

$version = '1.51.0'
$expectedHash = 'd69b10e1435aaf2114182b04f4dcbed13a94ef1a41b60dfd0b3e62966bbf80c4'
$uri = "https://csspeechstorage.blob.core.windows.net/drop/$version/RawJavaScriptSDK/microsoft.cognitiveservices.speech.sdk.bundle.js"
$vendorDirectory = Join-Path $PSScriptRoot '..\frontend\public\vendor'
$destination = Join-Path $vendorDirectory 'microsoft.cognitiveservices.speech.sdk.bundle.js'

New-Item -ItemType Directory -Path $vendorDirectory -Force | Out-Null
Invoke-WebRequest -Uri $uri -OutFile $destination

$actualHash = (Get-FileHash -Path $destination -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne $expectedHash) {
    Remove-Item -LiteralPath $destination -Force
    throw "Azure Speech SDK hash validation failed. Expected $expectedHash but received $actualHash."
}

Write-Host "Azure Speech SDK $version downloaded and verified."
