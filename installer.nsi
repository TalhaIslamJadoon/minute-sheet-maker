Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

; Minute Sheet Maker installer.
; - First install: assisted pages, user may choose disk/folder.
; - Auto-update: electron-updater runs this installer with
;     --updated /S --force-run [/D=<current install dir>]
;   Pages are skipped, files are replaced in the same folder, and the
;   app is relaunched. Database ("Minute Sheets" folder chosen by the
;   user) and settings (%APPDATA% userData) are outside $INSTDIR and
;   are never touched by install, update or uninstall.
!define APP_NAME "Minute Sheet Maker"
!define APP_VERSION "1.3.1"
!define APP_EXE "Minute Sheet Maker.exe"
!define APP_PUBLISHER "PIPS Abbottabad"

Name "${APP_NAME}"
OutFile "Minute-Sheet-Maker-Setup-${APP_VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "Software\${APP_NAME}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${APP_NAME} ${APP_VERSION}"
VIProductVersion "1.3.1.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "FileDescription" "${APP_NAME} Setup"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING

Var IsUpdate
Var ForceRun
Var CmdParams
Var FoundText

; Returns 1 in $FoundText when $CmdParams contains the needle on stack.
Function HasCmdArg
  Exch $R9 ; needle
  StrCpy $FoundText "0"
  StrLen $R7 $R9
  StrLen $R8 $CmdParams
  StrCpy $R6 0
  has_arg_loop:
    IntCmp $R6 $R8 has_arg_done has_arg_check has_arg_done
    has_arg_check:
      StrCpy $R5 $CmdParams $R7 $R6
      StrCmp $R5 $R9 has_arg_found
      IntOp $R6 $R6 + 1
      Goto has_arg_loop
    has_arg_found:
      StrCpy $FoundText "1"
    has_arg_done:
  Pop $R9
FunctionEnd

Function SkipPageIfUpdate
  ${If} $IsUpdate == "1"
    Abort
  ${EndIf}
FunctionEnd

Function DirectoryPagePre
  ${If} $IsUpdate == "1"
    Abort
  ${EndIf}
FunctionEnd

; If the user picks a plain disk/folder (e.g. D:\ or D:\Apps), install
; into a "Minute Sheet Maker" sub-folder. This also protects uninstall
; (RMDir /r $INSTDIR) from ever pointing at a whole disk/folder.
Function InstFilesPre
  Push "${APP_NAME}"
  Call HasCmdArgOnInstDir
  ${If} $FoundText == "0"
    StrCpy $INSTDIR "$INSTDIR\${APP_NAME}"
  ${EndIf}
FunctionEnd

; Same substring search, against $INSTDIR instead of the command line.
Function HasCmdArgOnInstDir
  Exch $R9 ; needle
  StrCpy $FoundText "0"
  StrLen $R7 $R9
  StrLen $R8 $INSTDIR
  StrCpy $R6 0
  instdir_loop:
    IntCmp $R6 $R8 instdir_done instdir_check instdir_done
    instdir_check:
      StrCpy $R5 $INSTDIR $R7 $R6
      StrCmp $R5 $R9 instdir_found
      IntOp $R6 $R6 + 1
      Goto instdir_loop
    instdir_found:
      StrCpy $FoundText "1"
    instdir_done:
  Pop $R9
FunctionEnd

Function .onInit
  StrCpy $IsUpdate "0"
  StrCpy $ForceRun "0"
  ${GetParameters} $CmdParams

  Push "--updated"
  Call HasCmdArg
  ${If} $FoundText == "1"
    StrCpy $IsUpdate "1"
  ${EndIf}

  Push "--force-run"
  Call HasCmdArg
  ${If} $FoundText == "1"
    StrCpy $ForceRun "1"
  ${EndIf}

  ${If} $IsUpdate == "1"
    ; Update install is always silent, even if /S was somehow omitted.
    SetSilent silent
    ; electron-updater has already asked the app to quit; give it a
    ; moment, then make sure no copy still locks the program files.
    Sleep 1500
    nsExec::ExecToLog 'taskkill /IM "${APP_EXE}" /T /F'
    Pop $0
    Sleep 500
  ${ElseIf} ${Silent}
    ; Manual silent install over a running copy: same protection.
    nsExec::ExecToLog 'taskkill /IM "${APP_EXE}" /T /F'
    Pop $0
    Sleep 500
  ${EndIf}
FunctionEnd

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE DirectoryPagePre
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_CUSTOMFUNCTION_PRE InstFilesPre
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Minute Sheet Maker abhi chalaye"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfUpdate
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
  ; Sanitize again here so silent installs (/S, auto-update) are covered
  ; even when page functions do not run.
  Call InstFilesPre
  SetOutPath "$INSTDIR"
  File /r "release\win-unpacked\*.*"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\Uninstall.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\${APP_NAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\${APP_NAME}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker" "NoRepair" 1

  ; Auto-update relaunch: --force-run, or any silent update install.
  ${If} $ForceRun == "1"
    Exec '"$INSTDIR\${APP_EXE}" --updated'
  ${ElseIf} $IsUpdate == "1"
  ${AndIf} ${Silent}
    Exec '"$INSTDIR\${APP_EXE}" --updated'
  ${EndIf}
SectionEnd

Section "Uninstall"
  ; Program files + shortcuts only. The user's "Minute Sheets"
  ; database folder and app settings are deliberately left alone.
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\Uninstall.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MinuteSheetMaker"
  DeleteRegKey HKCU "Software\${APP_NAME}"
SectionEnd
