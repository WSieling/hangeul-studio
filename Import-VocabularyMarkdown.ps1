<#
.SYNOPSIS
    Imports vocabulary from korean_current_vocab.md into Hangeul Studio.
.DESCRIPTION
    Parses Markdown tables and sample sentences, maps section names to tags,
    and creates or enriches entries through the Hangeul Studio API.
    Entries with matching Korean text are merged instead of duplicated.
#>
[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$MarkdownPath = (Join-Path $PSScriptRoot 'korean_current_vocab.md'),
    [string]$ApiBaseUrl = 'http://localhost:5161'
)

$ErrorActionPreference = 'Stop'
$ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')

$sectionTags = @{
    'People & Jobs' = 'people-jobs'
    'Animals' = 'animals'
    'Colors' = 'colors'
    'Countries' = 'countries'
    'Common Phrases' = 'common-phrases'
    'Useful Grammar Words' = 'grammar'
    'Native Korean Numbers 1-9' = 'native-numbers'
    'Age Numbers' = 'age'
    'Sample Sentences' = 'sample-sentences'
}

$romanizationOverrides = @{
    '저는' = 'jeo-neun'
    '보라는' = 'bo-ra-neun'
    '보라가' = 'bo-ra-ga'
    '이에요 / 예요' = 'i-e-yo / ye-yo'
}

function Get-MarkdownCells([string]$Line) {
    $trimmed = $Line.Trim()
    if ($trimmed.StartsWith('|')) {
        $trimmed = $trimmed.Substring(1)
    }
    if ($trimmed.EndsWith('|')) {
        $trimmed = $trimmed.Substring(0, $trimmed.Length - 1)
    }

    return @($trimmed.Split('|') | ForEach-Object { $_.Trim() })
}

function Get-EntryKey([string]$KoreanText) {
    return $KoreanText.Trim()
}

function Normalize-Tags([object[]]$Tags) {
    return @(
        $Tags |
            ForEach-Object { "$_".Trim().ToLowerInvariant() } |
            Where-Object { $_ } |
            Select-Object -Unique |
            Sort-Object
    )
}

function New-ImportEntry(
    [string]$KoreanText,
    [string]$EnglishMeaning,
    [string]$Romanization,
    [string]$PronunciationNotes,
    [string]$Section
) {
    $tags = @('imported-md')
    if ($sectionTags.ContainsKey($Section)) {
        $tags += $sectionTags[$Section]
    }

    return [pscustomobject]@{
        koreanText = $KoreanText.Trim()
        englishMeaning = $EnglishMeaning.Trim()
        romanization = $Romanization.Trim()
        pronunciationNotes = $PronunciationNotes.Trim()
        tags = Normalize-Tags $tags
    }
}

function Read-MarkdownVocabulary([string]$Path) {
    $lines = @(Get-Content -LiteralPath $Path -Encoding UTF8)
    $entries = [System.Collections.Generic.List[object]]::new()
    $section = ''

    for ($index = 0; $index -lt $lines.Count; $index++) {
        $line = $lines[$index]

        if ($line -match '^##\s+(.+?)\s*$') {
            $section = $Matches[1].Trim()
            continue
        }

        if (
            $line.TrimStart().StartsWith('|') -and
            $index + 1 -lt $lines.Count -and
            $lines[$index + 1] -match '^\s*\|?\s*:?-{3,}'
        ) {
            $headers = Get-MarkdownCells $line
            $index += 2

            while ($index -lt $lines.Count -and $lines[$index].TrimStart().StartsWith('|')) {
                $cells = Get-MarkdownCells $lines[$index]
                $row = @{}
                for ($cellIndex = 0; $cellIndex -lt $headers.Count; $cellIndex++) {
                    $row[$headers[$cellIndex]] =
                        if ($cellIndex -lt $cells.Count) { $cells[$cellIndex] } else { '' }
                }

                $korean = "$($row['Korean'])".Trim()
                $english = if ($row.ContainsKey('English')) {
                    "$($row['English'])".Trim()
                }
                elseif ($row.ContainsKey('Meaning')) {
                    "$($row['Meaning'])".Trim()
                }
                else {
                    "$($row['Number'])".Trim()
                }

                if ($korean -and $english) {
                    $romanization = "$($row['Pronunciation'])".Trim()
                    if (-not $romanization -and $romanizationOverrides.ContainsKey($korean)) {
                        $romanization = $romanizationOverrides[$korean]
                    }

                    $soundsLike = "$($row['Sounds like'])".Trim()
                    $notes = if ($soundsLike) { "Sounds like: $soundsLike" } else { '' }
                    $entries.Add(
                        (New-ImportEntry $korean $english $romanization $notes $section)
                    )
                }

                $index++
            }

            $index--
            continue
        }

        if ($section -eq 'Sample Sentences' -and $line -match '^\s*-\s+(.+?)\s*$') {
            $korean = $Matches[1].Trim()
            $romanization = ''
            $english = ''

            if ($index + 1 -lt $lines.Count -and $lines[$index + 1] -match '^\s*\*(.+)\*\s*$') {
                $romanization = ($Matches[1] -replace '\s*/\s*', ' ').Trim()
                $index++
            }
            if ($index + 1 -lt $lines.Count) {
                $candidate = $lines[$index + 1].Trim()
                if ($candidate -and -not $candidate.StartsWith('-')) {
                    $english = $candidate
                    $index++
                }
            }

            if ($korean -and $english -and $romanization) {
                $entries.Add(
                    (New-ImportEntry $korean $english $romanization '' $section)
                )
            }
        }
    }

    return $entries
}

function Get-ExistingEntries {
    $response = Invoke-WebRequest -Uri "$ApiBaseUrl/api/entries" -UseBasicParsing
    $parsed = $response.Content | ConvertFrom-Json
    $entries = [System.Collections.Generic.List[object]]::new()
    foreach ($entry in $parsed) {
        $entries.Add($entry)
    }
    return $entries
}

function Save-Entry([object]$Entry, [Nullable[int64]]$Id) {
    $body = $Entry | ConvertTo-Json -Depth 5
    if ($null -eq $Id) {
        return Invoke-RestMethod `
            -Uri "$ApiBaseUrl/api/entries" `
            -Method Post `
            -ContentType 'application/json; charset=utf-8' `
            -Body $body
    }

    return Invoke-RestMethod `
        -Uri "$ApiBaseUrl/api/entries/$Id" `
        -Method Put `
        -ContentType 'application/json; charset=utf-8' `
        -Body $body
}

if (-not (Test-Path -LiteralPath $MarkdownPath -PathType Leaf)) {
    throw "Markdown vocabulary file was not found: $MarkdownPath"
}

try {
    $health = Invoke-RestMethod -Uri "$ApiBaseUrl/api/health" -TimeoutSec 5
    if ($health.status -ne 'ok') {
        throw 'The health endpoint did not return status ok.'
    }
}
catch {
    throw "Hangeul Studio is not available at $ApiBaseUrl. Start it before importing."
}

$importEntries = @(Read-MarkdownVocabulary $MarkdownPath)
if ($importEntries.Count -eq 0) {
    throw "No vocabulary entries were found in $MarkdownPath."
}

$existingByKey = @{}
foreach ($entry in (Get-ExistingEntries)) {
    $existingByKey[(Get-EntryKey $entry.koreanText)] = $entry
}

$created = 0
$updated = 0
$skipped = 0

foreach ($entry in $importEntries) {
    $key = Get-EntryKey $entry.koreanText
    $existing = $existingByKey[$key]

    if ($null -eq $existing) {
        if ($PSCmdlet.ShouldProcess($entry.koreanText, 'Create vocabulary entry')) {
            $saved = Save-Entry $entry $null
            $existingByKey[$key] = $saved
            $created++
        }
        continue
    }

    $merged = [pscustomobject]@{
        koreanText = $existing.koreanText
        englishMeaning = $existing.englishMeaning
        romanization = if ("$($existing.romanization)".Trim()) {
            $existing.romanization
        } else {
            $entry.romanization
        }
        pronunciationNotes = if ("$($existing.pronunciationNotes)".Trim()) {
            $existing.pronunciationNotes
        } else {
            $entry.pronunciationNotes
        }
        tags = Normalize-Tags (@($existing.tags) + @($entry.tags))
    }

    $changed =
        "$($merged.romanization)" -ne "$($existing.romanization)" -or
        "$($merged.pronunciationNotes)" -ne "$($existing.pronunciationNotes)" -or
        (@($merged.tags) -join '|') -ne (@(Normalize-Tags $existing.tags) -join '|')

    if (-not $changed) {
        $skipped++
        continue
    }

    if ($PSCmdlet.ShouldProcess($entry.koreanText, 'Merge vocabulary entry')) {
        $saved = Save-Entry $merged ([int64]$existing.id)
        $existingByKey[$key] = $saved
        $updated++
    }
}

Write-Host ''
Write-Host 'Vocabulary Markdown import complete.' -ForegroundColor Green
Write-Host "  Parsed:  $($importEntries.Count)"
Write-Host "  Created: $created"
Write-Host "  Updated: $updated"
Write-Host "  Skipped: $skipped"
