# PowerShell script to start the backend from the repository v1 folder
# Usage: run this script from the repository root or double-click in Explorer.

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $scriptDir 'backend'

if (-not (Test-Path $backendDir)) {
  Write-Host "Backend folder not found at $backendDir. Ensure this script is located in the v1 folder." -ForegroundColor Red
  exit 1
}

Set-Location -Path $backendDir

if (-not (Test-Path '.env')) {
  if (Test-Path '.env.example') {
    Copy-Item '.env.example' '.env'
    Write-Host "Copied .env.example -> .env"
  } else {
    $envContent = @"
MONGODB_URI=mongodb://127.0.0.1:27017/bbdivs
JWT_SECRET=replace-with-a-long-random-secret-min-32-chars
PORT=5001
INITIAL_ADMIN_EMAIL=admin@test.com
INITIAL_ADMIN_PASSWORD=replace-with-a-unique-admin-password
ETH_RPC_URL=http://127.0.0.1:8545
ETH_CHAIN_ID=31337
DOC_INTEGRITY_CONTRACT_ADDRESS=0x0000000000000000000000000000000000000000
SIGNING_PRIVATE_KEY=
STORAGE_ENCRYPTION_KEY=
"@
    $envContent | Out-File -Encoding ascii .env
    Write-Host "Created .env with placeholders. Set unique secrets in .env before use."
  }
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Host "npm not found in PATH. Please install Node.js: https://nodejs.org/" -ForegroundColor Yellow
  Write-Host "You can still run the server by installing dependencies on another machine with npm." -ForegroundColor Yellow
  exit 1
}

Write-Host "Installing dependencies (may be skipped if already installed)..."
npm install

Write-Host "Starting backend (development mode)..."
try {
  npm run dev
} catch {
  Write-Host "Failed to start with 'npm run dev'. Try 'npm start' or inspect package.json scripts." -ForegroundColor Red
  exit 1
}
