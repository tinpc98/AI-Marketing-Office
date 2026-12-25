Unicode true
RequestExecutionLevel user
Name "AI Marketing Office ${VERSION}"
Icon "${ICONFILE}"
UninstallIcon "${ICONFILE}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\AI Marketing Office"
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "x64.nsh"
!define APP "AI Marketing Office"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIMarketingOffice"
!define RUNKEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\AI Marketing Office.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Yêu cầu Windows x64."
    Abort
  ${EndIf}
FunctionEnd

!macro StopBackend
  IfFileExists "$INSTDIR\desktop\launch.mjs" 0 stopped
  nsExec::Exec '"$INSTDIR\node.exe" "$INSTDIR\desktop\launch.mjs" --stop'
  Pop $0
  StrCmp $0 "0" success
  MessageBox MB_ICONSTOP "Dịch vụ đang bận hoặc không thể xác minh. Hãy dừng dịch vụ trong ứng dụng rồi thử lại."
  Abort
success:
  Sleep 1500
stopped:
!macroend

Section "Cài đặt"
  SetShellVarContext current
  !insertmacro StopBackend
  IfFileExists "$INSTDIR\desktop\launch.mjs" 0 freshInstall
    nsExec::Exec '"$INSTDIR\node.exe" "$INSTDIR\desktop\launch.mjs" --remove-boot'
    Pop $0
    StrCmp $0 "0" bootRemovalComplete
    MessageBox MB_ICONSTOP "Không thể gỡ lịch khởi động cũ. Hãy xóa lịch AI Marketing Office trong Task Scheduler rồi chạy bộ cài lại."
    Abort
  bootRemovalComplete:
  freshInstall:
  DeleteRegValue HKCU "${RUNKEY}" "AIMarketingOffice"
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortcut "$SMPROGRAMS\${APP}\${APP}.lnk" "$INSTDIR\${APP}.exe"
  CreateShortcut "$SMPROGRAMS\${APP}\Gỡ cài đặt.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  !insertmacro StopBackend
  IfFileExists "$INSTDIR\desktop\launch.mjs" 0 skipBootRemoval
  nsExec::Exec '"$INSTDIR\node.exe" "$INSTDIR\desktop\launch.mjs" --remove-boot'
  Pop $0
  StrCmp $0 "0" skipBootRemoval
  MessageBox MB_ICONEXCLAMATION "Không gỡ được lịch khởi động cũ. Hãy kiểm tra Task Scheduler sau khi gỡ cài đặt."
skipBootRemoval:
  Delete "$INSTDIR\AI Marketing Office - S-1-*.xml"
  DeleteRegValue HKCU "${RUNKEY}" "AIMarketingOffice"
  DeleteRegKey HKCU "${UNKEY}"
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}\Gỡ cài đặt.lnk"
  RMDir "$SMPROGRAMS\${APP}"
  !include "${DELETEFILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
