Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "AI Marketing Office"
Icon "${ICONFILE}"
OutFile "${LAUNCHER}"
!include FileFunc.nsh
Section
  SetOutPath "$EXEDIR"
  ${GetParameters} $0
  StrCmp $0 "--background" background
  nsExec::Exec '"$EXEDIR\node.exe" "$EXEDIR\desktop\launch.mjs"'
  Pop $1
  StrCmp $1 "0" done
  MessageBox MB_ICONSTOP "Không thể mở AI Marketing Office. Kiểm tra quyền thư mục và trình duyệt mặc định."
  Goto done
background:
  nsExec::Exec '"$EXEDIR\node.exe" "$EXEDIR\desktop\launch.mjs" --background'
  Pop $1
  SetErrorLevel $1
done:
SectionEnd
