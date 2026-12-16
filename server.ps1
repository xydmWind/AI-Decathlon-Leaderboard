param(
    [int]$Port = 8765,
    [string]$DataDir = "",
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$AppRoot = $PSScriptRoot
$ParentDir = Split-Path -Parent $AppRoot

# Build prioritized search directories for AI Decathlon JSON files
$SearchDirs = New-Object System.Collections.Generic.List[string]
if (-not [string]::IsNullOrWhiteSpace($DataDir) -and (Test-Path -LiteralPath $DataDir)) {
    $SearchDirs.Add((Resolve-Path -LiteralPath $DataDir).Path)
}
$CandidateDirs = @(
    (Join-Path $ParentDir "AI Decathlon"),
    (Join-Path $AppRoot "data"),
    $AppRoot,
    $ParentDir
)
foreach ($d in $CandidateDirs) {
    if ((Test-Path -LiteralPath $d -PathType Container)) {
        $resolved = (Resolve-Path -LiteralPath $d).Path
        if (-not $SearchDirs.Contains($resolved)) {
            $SearchDirs.Add($resolved)
        }
    }
}

function Get-MimeType([string]$FilePath) {
    switch ([System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css"  { return "text/css; charset=utf-8" }
        ".js"   { return "application/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".svg"  { return "image/svg+xml" }
        ".png"  { return "image/png" }
        ".ico"  { return "image/x-icon" }
        default { return "application/octet-stream" }
    }
}

function Inspect-DecathlonJson([System.IO.FileInfo]$File) {
    try {
        # Skip huge unrelated JSON files (> 20 MB)
        if ($File.Length -gt 20MB -or $File.Length -lt 50) { return $null }
        $raw = [System.IO.File]::ReadAllText($File.FullName, [System.Text.Encoding]::UTF8)
        $obj = $raw | ConvertFrom-Json
        if ($null -eq $obj) { return $null }

        $propNames = @($obj.PSObject.Properties | ForEach-Object { $_.Name })
        $hasModels = $propNames -contains "models"
        $hasTasks = $propNames -contains "tasks"
        if (-not ($hasModels -and $hasTasks)) { return $null }

        $kind = $null
        $modelCount = 0
        $capMinutes = $null
        $updated = if ($propNames -contains "updated" -and $obj.updated) { [string]$obj.updated } else { "" }

        if (($propNames -contains "unlimited") -and ($null -ne $obj.unlimited) -and ($obj.unlimited.PSObject.Properties.Name -contains "scores")) {
            $kind = "unlimited"
            $modelCount = @($obj.unlimited.scores.PSObject.Properties).Count
            if ($obj.unlimited.PSObject.Properties.Name -contains "cap_minutes" -and $null -ne $obj.unlimited.cap_minutes) {
                $capMinutes = $obj.unlimited.cap_minutes
            } elseif (($propNames -contains "condition") -and $null -ne $obj.condition -and ($obj.condition.PSObject.Properties.Name -contains "cap_minutes")) {
                $capMinutes = $obj.condition.cap_minutes
            }
            if ([string]::IsNullOrWhiteSpace($updated) -and ($obj.unlimited.PSObject.Properties.Name -contains "updated")) {
                $updated = [string]$obj.unlimited.updated
            }
        } elseif (($propNames -contains "scores") -and ($null -ne $obj.scores)) {
            $kind = "normal"
            $modelCount = @($obj.scores.PSObject.Properties).Count
        } else {
            return $null
        }

        $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($File.FullName))
        $safeId = $b64.Replace('+', '-').Replace('/', '_').TrimEnd('=')

        return [PSCustomObject]@{
            id           = $safeId
            kind         = $kind
            name         = $File.Name
            dir          = $File.DirectoryName
            fullPath     = $File.FullName
            updated      = $updated
            modelCount   = $modelCount
            capMinutes   = $capMinutes
            lastModified = $File.LastWriteTimeUtc.ToString("o")
            sizeBytes    = $File.Length
        }
    } catch {
        return $null
    }
}

$script:FileRegistry = @{}

function Scan-Datasets {
    $normalList = New-Object System.Collections.Generic.List[object]
    $unlimitedList = New-Object System.Collections.Generic.List[object]
    $seenPaths = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)
    $newRegistry = @{}

    foreach ($dir in $SearchDirs) {
        if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
        $files = Get-ChildItem -LiteralPath $dir -Filter "*.json" -File -ErrorAction SilentlyContinue
        foreach ($f in $files) {
            if ($seenPaths.Contains($f.FullName)) { continue }
            [void]$seenPaths.Add($f.FullName)

            $info = Inspect-DecathlonJson $f
            if ($null -eq $info) { continue }

            $newRegistry[$info.id] = $info
            if ($info.kind -eq "normal") {
                $normalList.Add($info)
            } elseif ($info.kind -eq "unlimited") {
                $unlimitedList.Add($info)
            }
        }
    }

    $script:FileRegistry = $newRegistry

    $sortedNormal = @($normalList | Sort-Object -Property @{Expression = { $_.updated }; Descending = $true}, @{Expression = { $_.lastModified }; Descending = $true})
    $sortedUnlimited = @($unlimitedList | Sort-Object -Property @{Expression = { $_.updated }; Descending = $true}, @{Expression = { $_.lastModified }; Descending = $true})

    # Prefer matching updated date if possible, otherwise newest of each
    $defaultNormal = if ($sortedNormal.Count -gt 0) { $sortedNormal[0] } else { $null }
    $defaultUnlimited = $null
    if ($sortedUnlimited.Count -gt 0) {
        if ($null -ne $defaultNormal -and -not [string]::IsNullOrWhiteSpace($defaultNormal.updated)) {
            $sameDate = $sortedUnlimited | Where-Object { $_.updated -eq $defaultNormal.updated } | Select-Object -First 1
            if ($null -ne $sameDate) { $defaultUnlimited = $sameDate }
        }
        if ($null -eq $defaultUnlimited) { $defaultUnlimited = $sortedUnlimited[0] }
    }

    return [PSCustomObject]@{
        searchDirs       = @($SearchDirs)
        normal           = @($sortedNormal | ForEach-Object { [PSCustomObject]@{ id = $_.id; name = $_.name; dir = $_.dir; updated = $_.updated; modelCount = $_.modelCount; lastModified = $_.lastModified; sizeBytes = $_.sizeBytes } })
        unlimited        = @($sortedUnlimited | ForEach-Object { [PSCustomObject]@{ id = $_.id; name = $_.name; dir = $_.dir; updated = $_.updated; modelCount = $_.modelCount; capMinutes = $_.capMinutes; lastModified = $_.lastModified; sizeBytes = $_.sizeBytes } })
        defaultNormalId  = if ($null -ne $defaultNormal) { $defaultNormal.id } else { $null }
        defaultUnlimitedId = if ($null -ne $defaultUnlimited) { $defaultUnlimited.id } else { $null }
    }
}

function Write-ResponseBytes($Response, [int]$StatusCode, [string]$ContentType, [byte[]]$Bytes) {
    $Response.StatusCode = $StatusCode
    $Response.ContentType = $ContentType
    $Response.Headers.Add("Cache-Control", "no-store")
    $Response.ContentLength64 = $Bytes.LongLength
    $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    $Response.OutputStream.Close()
}

function Write-ResponseJson($Response, [int]$StatusCode, $Object) {
    $json = $Object | ConvertTo-Json -Depth 8 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    Write-ResponseBytes $Response $StatusCode "application/json; charset=utf-8" $bytes
}

# Start HttpListener (auto-increment port if in use)
$Listener = $null
$SelectedPort = $Port
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $tryPort = $Port + $attempt
    $candidate = New-Object System.Net.HttpListener
    $candidate.Prefixes.Add("http://127.0.0.1:$tryPort/")
    try {
        $candidate.Start()
        $Listener = $candidate
        $SelectedPort = $tryPort
        break
    } catch {
        try { $candidate.Close() } catch {}
    }
}

if ($null -eq $Listener) {
    Write-Error "Failed to start local HTTP server on ports $Port..$($Port + 19)."
    exit 1
}

$BaseUrl = "http://127.0.0.1:$SelectedPort/"
$InitialScan = Scan-Datasets

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  AI Decathlon Leaderboard & Radar Comparison Server" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  URL        : $BaseUrl" -ForegroundColor Green
Write-Host "  Scan Dirs  : $($SearchDirs -join '; ')" -ForegroundColor Gray
Write-Host "  Normal JSON: $(if ($InitialScan.normal.Count -gt 0) { $InitialScan.normal[0].name + ' (' + $InitialScan.normal[0].updated + ')' } else { 'None found - drop JSON in browser' })" -ForegroundColor Yellow
Write-Host "  Unlim JSON : $(if ($InitialScan.unlimited.Count -gt 0) { $InitialScan.unlimited[0].name + ' (' + $InitialScan.unlimited[0].updated + ')' } else { 'None found - drop JSON in browser' })" -ForegroundColor Yellow
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

if ($OpenBrowser) {
    try {
        Start-Process $BaseUrl
    } catch {
        Write-Warning "Could not automatically open browser. Please visit $BaseUrl manually."
    }
}

try {
    while ($Listener.IsListening) {
        $async = $Listener.BeginGetContext($null, $null)
        while (-not $async.AsyncWaitHandle.WaitOne(250)) {
            if (-not $Listener.IsListening) { break }
        }
        if (-not $Listener.IsListening) { break }

        $Context = $Listener.EndGetContext($async)
        $Req = $Context.Request
        $Res = $Context.Response

        try {
            $path = $Req.Url.AbsolutePath

            if ($path -eq "/api/discover") {
                $scan = Scan-Datasets
                Write-ResponseJson $Res 200 $scan
                continue
            }

            if ($path -eq "/api/file") {
                $id = $Req.QueryString["id"]
                if ([string]::IsNullOrWhiteSpace($id)) {
                    Write-ResponseJson $Res 400 @{ error = "Missing id parameter" }
                    continue
                }
                if (-not $script:FileRegistry.ContainsKey($id)) {
                    [void](Scan-Datasets)
                }
                if (-not $script:FileRegistry.ContainsKey($id)) {
                    Write-ResponseJson $Res 404 @{ error = "Dataset file not found" }
                    continue
                }
                $entry = $script:FileRegistry[$id]
                if (-not (Test-Path -LiteralPath $entry.fullPath -PathType Leaf)) {
                    Write-ResponseJson $Res 404 @{ error = "File no longer exists on disk" }
                    continue
                }
                $bytes = [System.IO.File]::ReadAllBytes($entry.fullPath)
                Write-ResponseBytes $Res 200 "application/json; charset=utf-8" $bytes
                continue
            }

            # Static files from $AppRoot
            $rel = if ($path -eq "/" -or [string]::IsNullOrWhiteSpace($path)) { "index.html" } else { $path.TrimStart("/") }
            $rel = [System.Uri]::UnescapeDataString($rel)
            if ($rel.Contains("..") -or $rel.Contains(":") -or $rel.StartsWith("\") -or $rel.StartsWith("/")) {
                Write-ResponseJson $Res 403 @{ error = "Forbidden path" }
                continue
            }

            $targetPath = Join-Path $AppRoot ($rel -replace "/", "\")
            $fullTarget = [System.IO.Path]::GetFullPath($targetPath)
            $fullRoot = [System.IO.Path]::GetFullPath($AppRoot)
            if (-not $fullTarget.StartsWith($fullRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
                Write-ResponseJson $Res 403 @{ error = "Forbidden path" }
                continue
            }

            if (Test-Path -LiteralPath $fullTarget -PathType Leaf) {
                $bytes = [System.IO.File]::ReadAllBytes($fullTarget)
                Write-ResponseBytes $Res 200 (Get-MimeType $fullTarget) $bytes
            } else {
                Write-ResponseJson $Res 404 @{ error = "Not found: $path" }
            }
        } catch {
            try {
                Write-ResponseJson $Res 500 @{ error = $_.Exception.Message }
            } catch {}
        }
    }
} finally {
    try { $Listener.Stop() } catch {}
    try { $Listener.Close() } catch {}
}
