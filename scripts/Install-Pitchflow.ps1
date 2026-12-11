#Requires -Version 5.1
[CmdletBinding()]
param([switch]$SkipData, [switch]$ReprocessData)
$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    foreach ($cmd in @('py.exe', 'npm.cmd', 'docker.exe')) {
        if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Install prerequisite $cmd before running setup." }
    }
    Invoke-Checked docker.exe @('compose', 'version')
    if (-not (Test-Path '.venv\Scripts\python.exe')) {
        Invoke-Checked py.exe @('-3.12', '-m', 'venv', '.venv')
    }
    $python = (Resolve-Path '.venv\Scripts\python.exe').Path
    Invoke-Checked $python @('-m', 'pip', 'install', '-r', 'backend/requirements.txt')
    Invoke-Checked docker.exe @('compose', 'up', '-d', '--wait', 'db')
    Invoke-Checked $python @('-m', 'alembic', 'upgrade', 'head')
    if (-not $SkipData) {
        $revision = 'e2cd82b064902a4d42de128de6bf9043e62c6d80'
        $dir = "data/kbo/hf-$revision"
        New-Item -ItemType Directory -Force $dir | Out-Null
        $hashes = @(
            '2e2cbd28aaf4d39bfa1581be53f59bcf8525a11309468940b821182e46587bb6',
            '48adc9682c10b17dfb525aba53e2d61278631cd63bc93bb7df2ae3999681b01c',
            '5f6204ca1370347ab562b1c56a9d58fcb0774c1118ac65f611ffef29c6d09f78',
            'ca2efc272878aa39310961861bed9ec18e93b003815c113558b5bc488af83193'
        )
        $parquets = @()
        for ($i = 0; $i -lt $hashes.Count; $i++) {
            $name = "kbo_pbp_$(2023 + $i).parquet"
            $file = Join-Path $dir $name
            if (-not (Test-Path $file)) {
                $partial = "$file.partial"
                Invoke-Checked curl.exe @('--fail', '--location', '--retry', '3', '--output', $partial,
                    "https://huggingface.co/datasets/slothman3878/kbo_playbyplay/resolve/$revision/v0/$name")
                if ((Get-FileHash -Algorithm SHA256 -Path $partial).Hash -ne $hashes[$i]) { throw "Checksum failed for $name" }
                Move-Item -LiteralPath $partial -Destination $file
            }
            if ((Get-FileHash -Algorithm SHA256 -Path $file).Hash -ne $hashes[$i]) { throw "Existing file checksum failed for $name" }
            $parquets += $file
        }
        $base = @('--league','KBO','--start','2023-01-01','--end','2026-12-31')
        # ETL upserts allow a partial or interrupted install to resume.
        $etlArgs = @('-m','etl.run') + $base
        foreach ($file in $parquets) { $etlArgs += @('--parquet', $file) }
        $probe = @'
from backend.app.db import engine
from sqlalchemy import text
with engine.connect() as connection:
    scope = "WHERE league='KBO' AND source_schema_version='v0-e2cd82b06490'"
    print(connection.execute(text("SELECT count(*) FROM pitches " + scope)).scalar_one())
    print(connection.execute(text("SELECT count(*) FROM pitch_context JOIN pitches USING(pitch_id) " + scope)).scalar_one())
'@
        $complete = & $python -c $probe
        if ($LASTEXITCODE -ne 0) { throw 'Could not query existing KBO rows' }
        if ($ReprocessData -or $complete[0] -ne '882451') { Invoke-Checked $python $etlArgs }
        if ($ReprocessData -or $complete[0] -ne '882451' -or $complete[1] -ne '882451') {
            Invoke-Checked $python (@('-m','etl.ui_context') + $base + $parquets)
        }
    }
    Invoke-Checked npm.cmd @('--prefix','frontend','ci')
    Invoke-Checked npm.cmd @('--prefix','frontend','run','build')
    Invoke-Checked docker.exe @('compose','up','-d','--build')
    Invoke-Checked docker.exe @('compose','ps')
} finally {
    Pop-Location
}
