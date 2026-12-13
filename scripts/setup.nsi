Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!define APP "무한성"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Muhanseong"
Name "무한성"
OutFile "release\Muhanseong-${APPVERSION}-Setup-x64.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Muhanseong"
SetCompressor /SOLID zlib
SetDatablockOptimize on
ShowInstDetails nevershow
VIProductVersion "${APPVERSION}.0"
VIAddVersionKey /LANG=1042 "ProductName" "무한성"
VIAddVersionKey /LANG=1042 "FileDescription" "무한성 바탕화면과 창호 런처"
VIAddVersionKey /LANG=1042 "FileVersion" "${APPVERSION}"
VIAddVersionKey /LANG=1042 "LegalCopyright" "Muhanseong"
!define MUI_ICON "public\mon.ico"
!define MUI_UNICON "public\mon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "무한성 설치"
!define MUI_WELCOMEPAGE_TEXT "현재 사용자 계정에 무한성 바탕화면과 창호 런처를 설치합니다.$\r$\n$\r$\n바탕화면은 설치 후 설정에서 테마 적용을 눌렀을 때 변경됩니다.$\r$\n$\r$\n이전 버전이 열려 있다면 알림 영역에서 무한성을 종료해 주세요."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Muhanseong.exe"
!define MUI_FINISHPAGE_RUN_TEXT "무한성 실행"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Windows 10 또는 11의 64비트 환경이 필요합니다."
    Abort
  ${EndIf}
FunctionEnd
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "release\win-x64\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\무한성.lnk" "$INSTDIR\Muhanseong.exe" "" "$INSTDIR\resources\app\out\mon.ico"
  CreateShortcut "$SMPROGRAMS\무한성.lnk" "$INSTDIR\Muhanseong.exe" "" "$INSTDIR\resources\app\out\mon.ico"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "무한성"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\resources\app\out\mon.ico"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  IfFileExists "$INSTDIR\Muhanseong.exe" 0 cleanup
  IfFileExists "$APPDATA\Muhanseong\original.json" 0 check
  MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "제거 전에 이전 배경을 복구할까요? 아니요를 선택하면 현재 배경과 백업이 보존됩니다." /SD IDCANCEL IDYES restore IDNO check
  Abort
  restore:
    ClearErrors
    ExecWait '"$INSTDIR\Muhanseong.exe" --restore-for-uninstall' $0
    IfErrors fail
    StrCmp $0 0 cleanup
    StrCmp $0 2 busy fail
  check:
    ClearErrors
    FileOpen $1 "$INSTDIR\Muhanseong.exe" a
    IfErrors busy
    FileClose $1
    Goto cleanup
  busy:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "작업표시줄 알림 영역에서 무한성을 종료한 다음 다시 시도해 주세요." /SD IDCANCEL IDRETRY retry
    Abort
  retry:
    IfFileExists "$APPDATA\Muhanseong\original.json" 0 check
    MessageBox MB_YESNO "이전 배경을 복구할까요?" /SD IDNO IDYES restore IDNO check
  fail:
    MessageBox MB_ICONEXCLAMATION "배경 복구에 실패하여 제거를 취소합니다. 원래 모니터를 연결한 다음 다시 시도해 주세요." /SD IDOK
    Abort
  cleanup:
    Delete "$DESKTOP\무한성.lnk"
    Delete "$SMPROGRAMS\무한성.lnk"
    DeleteRegKey HKCU "${UNKEY}"
    !include "release\files.nsh"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
SectionEnd
