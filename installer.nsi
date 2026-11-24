Unicode true
!include "MUI2.nsh"

Name "Minute Sheet Maker"
OutFile "Minute-Sheet-Maker-Setup-1.0.0.exe"
InstallDir "$LOCALAPPDATA\Programs\Minute Sheet Maker"
InstallDirRegKey HKCU "Software\Minute Sheet Maker" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Minute Sheet Maker.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Minute Sheet Maker abhi chalaye"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "release\win-unpacked\*.*"

  CreateDirectory "$SMPROGRAMS\Minute Sheet Maker"
  CreateShortcut "$SMPROGRAMS\Minute Sheet Maker\Minute Sheet Maker.lnk" "$INSTDIR\Minute Sheet Maker.exe" "" "$INSTDIR\Minute Sheet Maker.exe" 0
  CreateShortcut "$SMPROGRAMS\Minute Sheet Maker\Uninstall.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0
  CreateShortcut "$DESKTOP\Minute Sheet Maker.lnk" "$INSTDIR\Minute Sheet Maker.exe" "" "$INSTDIR\Minute Sheet Maker.exe" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Minute Sheet Maker" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayName" "Minute Sheet Maker"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "Publisher" "PIPS Abbottabad"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayIcon" "$INSTDIR\Minute Sheet Maker.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Minute Sheet Maker.lnk"
  Delete "$SMPROGRAMS\Minute Sheet Maker\Minute Sheet Maker.lnk"
  Delete "$SMPROGRAMS\Minute Sheet Maker\Uninstall.lnk"
  RMDir "$SMPROGRAMS\Minute Sheet Maker"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker"
  DeleteRegKey HKCU "Software\Minute Sheet Maker"
SectionEnd
