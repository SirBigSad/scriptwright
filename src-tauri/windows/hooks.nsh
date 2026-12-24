; What the installer does besides Tauri's own part. .fdx, .fountain, .spmd and .scriptwright files open
; with the app on a double-click (bundle.fileAssociations in tauri.conf.json). These other kinds
; belong to other programs: here the app is only put on their "Open with" list, and whatever opens
; them on a double-click is left as it was.
!define SW_APP "Software\Classes\Applications\${MAINBINARYNAME}.exe"

!macro SW_EACH_OTHER DO
  !insertmacro ${DO} ".txt"
  !insertmacro ${DO} ".md"
  !insertmacro ${DO} ".docx"
  !insertmacro ${DO} ".pdf"
  !insertmacro ${DO} ".json"
!macroend
!macro SW_OFFER EXT
  WriteRegStr SHCTX "${SW_APP}\SupportedTypes" "${EXT}" ""
  WriteRegStr SHCTX "Software\Classes\${EXT}\OpenWithList\${MAINBINARYNAME}.exe" "" ""
!macroend
!macro SW_WITHDRAW EXT
  DeleteRegKey SHCTX "Software\Classes\${EXT}\OpenWithList\${MAINBINARYNAME}.exe"
  DeleteRegKey /ifempty SHCTX "Software\Classes\${EXT}\OpenWithList"
!macroend
; After an update Tauri's note of "what opened this before" names the app itself. Taken out with the
; app, or the kind would be left pointing at a program that is gone.
!macro SW_LET_GO EXT CLASS
  ReadRegStr $R0 SHCTX "Software\Classes\${EXT}" ""
  ${If} $R0 == "${CLASS}"
    DeleteRegValue SHCTX "Software\Classes\${EXT}" ""
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\${EXT}" "${CLASS}_backup"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${SW_APP}" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${SW_APP}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  !insertmacro SW_EACH_OTHER SW_OFFER
  ; Tells Windows to read its list of file kinds again.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro SW_EACH_OTHER SW_WITHDRAW
  DeleteRegKey SHCTX "${SW_APP}"
  !insertmacro SW_LET_GO ".fdx" "Scriptwright.FinalDraft"
  !insertmacro SW_LET_GO ".fountain" "Scriptwright.Fountain"
  !insertmacro SW_LET_GO ".spmd" "Scriptwright.Fountain"
  !insertmacro SW_LET_GO ".scriptwright" "Scriptwright.Backup"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
