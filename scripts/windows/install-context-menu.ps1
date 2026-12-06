param(
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BatPath = Resolve-Path (Join-Path $ScriptDir "convert-to-ofx.bat")
$RegPath = "HKCU:\Software\Classes\SystemFileAssociations\.pdf\shell\ekstre2ofx"
$SendToLink = Join-Path ([Environment]::GetFolderPath("SendTo")) "OFX'e Cevir (ekstre2ofx).lnk"

if ($Uninstall) {
  if (Test-Path $RegPath) {
    Remove-Item -Path $RegPath -Recurse -Force
    Write-Host "Explorer sag tik menusu kaldirildi."
  }
  if (Test-Path $SendToLink) {
    Remove-Item -Path $SendToLink -Force
    Write-Host "SendTo kisayolu kaldirildi."
  }
  exit 0
}

# 1. Explorer PDF context menu (HKCU - Yonetici izni gerektirmez)
New-Item -Path "$RegPath\command" -Force | Out-Null
Set-ItemProperty -Path $RegPath -Name "(Default)" -Value "OFX'e Cevir (ekstre2ofx)"
Set-ItemProperty -Path "$RegPath\command" -Name "(Default)" -Value "`"$BatPath`" `"%1`""

# 2. SendTo (Gonder) kisayolu
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($SendToLink)
$Shortcut.TargetPath = "$BatPath"
$Shortcut.WorkingDirectory = (Split-Path -Parent (Split-Path -Parent $ScriptDir))
$Shortcut.Save()

Write-Host "Kurulum tamamlandi! Windows Explorer'da PDF dosyalarina sag tiklayip 'OFX'e Cevir (ekstre2ofx)' secebilirsiniz."
