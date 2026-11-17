# 搭建两个本机测试库（都是假数据）：
#   - SQL Server：在本机实例里建库 customcharts_test + 只读登录名 customcharts_reader
#   - MySQL：用 D:\mysql1 里的免安装版，监听 127.0.0.1:3307，不注册成系统服务
# 密码随机生成，只写进当前用户的环境变量，不显示、不落文件：
#   CUSTOMCHARTS_TEST_MSSQL / CUSTOMCHARTS_TEST_MYSQL（连接串）、CUSTOMCHARTS_TEST_MYSQL_ROOT（MySQL root 密码）
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File scripts\setup-test-dbs.ps1            # 全部搭好（可重复执行）
#   powershell -ExecutionPolicy Bypass -File scripts\setup-test-dbs.ps1 -Action start   # 只启动 MySQL
#   powershell -ExecutionPolicy Bypass -File scripts\setup-test-dbs.ps1 -Action stop    # 停掉 MySQL
param(
  [ValidateSet('setup', 'start', 'stop')][string]$Action = 'setup',
  [string]$MysqlHome = 'D:\mysql1',
  [int]$MysqlPort = 3307,
  [string]$SqlServer = 'localhost',
  [int]$SqlServerPort = 1433,
  [switch]$SkipMssql,
  [switch]$SkipMysql
)
$ErrorActionPreference = 'Stop'
# 通过管道把 SQL 交给 sqlcmd / mysql 时不要带 BOM
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
try { [Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}
$root = Split-Path $PSScriptRoot -Parent
$tmp = Join-Path $root 'data\tmp'
$db = 'customcharts_test'
$reader = 'customcharts_reader'

function New-Secret {
  # 保证同时有大写、小写、数字，满足 SQL Server 的密码策略
  $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] 28
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $body = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
  return "Cc7$body"
}

function Set-UserEnv([string]$name, [string]$value) {
  [Environment]::SetEnvironmentVariable($name, $value, 'User')
  Set-Item -Path "Env:$name" -Value $value
}

function Get-UserEnv([string]$name) {
  $v = [Environment]::GetEnvironmentVariable($name, 'User')
  if (-not $v) { $v = [Environment]::GetEnvironmentVariable($name, 'Process') }
  return $v
}

function Test-Port([int]$port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

$mysqld = Join-Path $MysqlHome 'bin\mysqld.exe'
$mysql = Join-Path $MysqlHome 'bin\mysql.exe'
$mysqladmin = Join-Path $MysqlHome 'bin\mysqladmin.exe'
$ini = Join-Path $MysqlHome 'my.ini'

function Start-Mysql {
  if (Test-Port $MysqlPort) { return }
  Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=`"$ini`"" -WindowStyle Hidden
  foreach ($i in 1..60) {
    if (Test-Port $MysqlPort) { return }
    Start-Sleep -Seconds 1
  }
  throw "MySQL 60 秒内没有启动起来，请查看 $MysqlHome\data 下的 .err 日志"
}

# 用 root 执行一段 SQL。密码通过环境变量传给子进程，不出现在命令行里。
function Invoke-MysqlRoot([string]$sql, [string]$database = '') {
  $rootPw = Get-UserEnv 'CUSTOMCHARTS_TEST_MYSQL_ROOT'
  $old = $env:MYSQL_PWD
  if ($rootPw) { $env:MYSQL_PWD = $rootPw } else { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  try {
    $args = @("--defaults-file=$ini", '-uroot', '--protocol=tcp', '--default-character-set=utf8mb4')
    if ($database) { $args += $database }
    $sql | & $mysql @args
    if ($LASTEXITCODE -ne 0) { throw "mysql 执行失败（退出码 $LASTEXITCODE）" }
  } finally {
    if ($old) { $env:MYSQL_PWD = $old } else { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  }
}

if ($Action -eq 'start') { Start-Mysql; "MySQL 已在 127.0.0.1:$MysqlPort 运行"; return }
if ($Action -eq 'stop') {
  if (Test-Port $MysqlPort) {
    $rootPw = Get-UserEnv 'CUSTOMCHARTS_TEST_MYSQL_ROOT'
    $env:MYSQL_PWD = $rootPw
    try { & $mysqladmin "--defaults-file=$ini" -uroot --protocol=tcp shutdown } finally { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  }
  'MySQL 已停止'; return
}

# ---------------------------------------------------------------- 生成假数据脚本
node (Join-Path $PSScriptRoot 'gen-sample-sql.ts') $tmp
if ($LASTEXITCODE -ne 0) { throw '生成示例数据失败' }

# ---------------------------------------------------------------- SQL Server
if (-not $SkipMssql) {
  & sqlcmd -E -S $SqlServer -C -b -Q "IF DB_ID('$db') IS NULL CREATE DATABASE [$db]"
  if ($LASTEXITCODE -ne 0) { throw '建库失败' }
  & sqlcmd -E -S $SqlServer -C -b -d $db -f 65001 -i (Join-Path $tmp 'sample-mssql.sql') | Out-Null
  if ($LASTEXITCODE -ne 0) { throw '灌入 SQL Server 示例数据失败' }

  $pw = New-Secret
  $sql = @"
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$reader')
  CREATE LOGIN [$reader] WITH PASSWORD = N'$pw', DEFAULT_DATABASE = [$db], CHECK_EXPIRATION = OFF;
ELSE
  ALTER LOGIN [$reader] WITH PASSWORD = N'$pw';
GO
USE [$db];
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$reader')
  CREATE USER [$reader] FOR LOGIN [$reader];
ALTER ROLE db_datareader ADD MEMBER [$reader];
GO
EXIT
"@
  $sql | & sqlcmd -E -S $SqlServer -C -b | Out-Null
  if ($LASTEXITCODE -ne 0) { throw '创建只读登录名失败' }
  Set-UserEnv 'CUSTOMCHARTS_TEST_MSSQL' "Server=127.0.0.1,$SqlServerPort;Database=$db;User Id=$reader;Password=$pw;Encrypt=true;TrustServerCertificate=true"
  "SQL Server：库 $db 和只读登录名 $reader 已就绪，连接串在环境变量 CUSTOMCHARTS_TEST_MSSQL"
}

# ---------------------------------------------------------------- MySQL
if (-not $SkipMysql) {
  if (-not (Test-Path $mysqld)) { throw "没有找到 $mysqld" }
  $unix = $MysqlHome -replace '\\', '/'
  if (-not (Test-Path $ini)) {
    @"
[mysqld]
basedir=$unix
datadir=$unix/data
port=$MysqlPort
bind-address=127.0.0.1
mysqlx=OFF
character-set-server=utf8mb4

[client]
port=$MysqlPort
host=127.0.0.1
default-character-set=utf8mb4
"@ | Out-File -Encoding ascii $ini
  }
  $fresh = -not (Test-Path (Join-Path $MysqlHome 'data'))
  if ($fresh) {
    & $mysqld "--defaults-file=$ini" --initialize-insecure
    if ($LASTEXITCODE -ne 0) { throw 'MySQL 初始化失败' }
    # 新初始化的实例 root 是空密码
    [Environment]::SetEnvironmentVariable('CUSTOMCHARTS_TEST_MYSQL_ROOT', $null, 'User')
    Remove-Item Env:CUSTOMCHARTS_TEST_MYSQL_ROOT -ErrorAction SilentlyContinue
  }
  Start-Mysql

  if (-not (Get-UserEnv 'CUSTOMCHARTS_TEST_MYSQL_ROOT')) {
    # 给 root 换成随机密码，只允许本机登录
    $rootPw = New-Secret
    Invoke-MysqlRoot "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPw';"
    Set-UserEnv 'CUSTOMCHARTS_TEST_MYSQL_ROOT' $rootPw
  }

  Invoke-MysqlRoot "CREATE DATABASE IF NOT EXISTS $db CHARACTER SET utf8mb4;"
  $script = (Join-Path $tmp 'sample-mysql.sql') -replace '\\', '/'
  Invoke-MysqlRoot "source $script" $db

  $pw = New-Secret
  Invoke-MysqlRoot @"
CREATE USER IF NOT EXISTS '$reader'@'localhost' IDENTIFIED BY '$pw';
ALTER USER '$reader'@'localhost' IDENTIFIED BY '$pw';
CREATE USER IF NOT EXISTS '$reader'@'127.0.0.1' IDENTIFIED BY '$pw';
ALTER USER '$reader'@'127.0.0.1' IDENTIFIED BY '$pw';
GRANT SELECT, SHOW VIEW ON $db.* TO '$reader'@'localhost';
GRANT SELECT, SHOW VIEW ON $db.* TO '$reader'@'127.0.0.1';
"@
  Set-UserEnv 'CUSTOMCHARTS_TEST_MYSQL' "Server=127.0.0.1;Port=$MysqlPort;Database=$db;User=$reader;Password=$pw"
  "MySQL：127.0.0.1:$MysqlPort 上的库 $db 和只读用户 $reader 已就绪，连接串在环境变量 CUSTOMCHARTS_TEST_MYSQL"
}

# 示例脚本体积大，用完删掉
Remove-Item (Join-Path $tmp 'sample-*.sql') -ErrorAction SilentlyContinue
