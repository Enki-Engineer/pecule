; Accroches de l'installateur de Pécule pour Windows (bundle > windows > nsis > installerHooks).
;
; Le modèle de Tauri inclut ce fichier tel quel, avant ses propres définitions : une fonction écrite ici ne connaît
; ni ${PRODUCTNAME}, ni les variables du modèle, ni son greffon — elle dit $(^Name), le nom que porte l'installateur.
; Les macros NSIS_HOOK_*, elles, ne sont dépliées que dans les sections : elles connaissent tout.
;
; Trois choses que le modèle ne fait pas, et qu'il faut à Pécule :
;
;  1. Le dossier de l'appli s'écrit sans accent. Le modèle propose le nom du produit ; or MySQL pour Windows ne lit
;     un chemin que dans les lettres que connaît le système : « Pécule » passe sur un Windows français, pas sur un
;     Windows grec ou japonais. Le dossier s'appelle donc « Pecule », comme celui des données (lieu.rs) — le nom
;     affiché, lui, garde son accent partout (menu Démarrer, liste des applications).
;
;  2. L'appli est fermée avant qu'on touche à ses fichiers, et sa base avec elle. Le modèle ne connaît que le
;     programme de la fenêtre, qu'il arrête d'un coup : la base de Pécule n'aurait pas écrit ce qu'elle a en
;     mémoire, et ses programmes (Node, MySQL), encore en service, ne se laisseraient pas remplacer. L'appli sait
;     se fermer quand on le lui demande (« --quitter », instance.rs) : elle arrête son serveur et sa base, puis rend
;     la main. Ce n'est qu'à défaut qu'elle est arrêtée d'office — son superviseur ferme alors la base de lui-même.
;
;  3. Une mise à jour retire ce que la version d'avant avait posé. Le modèle écrit les fichiers nouveaux par-dessus
;     les anciens et laisse ceux qui ne servent plus : l'écran de Pécule change de noms de fichiers à chaque
;     version, le dossier grossirait sans fin, et la désinstallation, qui ne retire que les fichiers de la dernière
;     version, laisserait le reste. Le désinstallateur de la version en place, lui, sait ce qu'elle a posé : il est
;     appelé en mode « mise à jour », qui garde les raccourcis, les réglages et — comme toujours — les données.
;
; Rien ici ne touche aux données du foyer (%APPDATA%\Pecule) : elles ne s'effacent que depuis l'appli.

!define PECULE_DOSSIER "Pecule"

; Le dossier proposé, avant la première page : celui où l'appli ira vraiment. Une installation déjà en place garde
; le sien (le modèle l'a relu dans le registre) ; un dossier choisi à la main sur la page est pris tel quel.
!define MUI_CUSTOMFUNCTION_GUIINIT PeculeDossier
Function PeculeDossier
  StrCmp $INSTDIR "$LOCALAPPDATA\$(^Name)" 0 garde
  IfFileExists "$INSTDIR\uninstall.exe" garde
    StrCpy $INSTDIR "$LOCALAPPDATA\${PECULE_DOSSIER}"
  garde:
FunctionEnd

; Le dossier qui porte le nom du produit devient « Pecule » — pour une installation sans fenêtre, qui n'a pas vu
; la fonction ci-dessus, et pour un dossier pris dans la liste, auquel la page ajoute elle-même le nom du produit.
; Le modèle vient de créer ce dossier : il est retiré s'il est vide.
!macro PECULE_SANS_ACCENT
  Push $R4
  Push $R5
  ${GetFileName} "$INSTDIR" $R4
  ${If} $R4 == "${PRODUCTNAME}"
  ${AndIf} "${PRODUCTNAME}" != "${PECULE_DOSSIER}"
  ${AndIfNot} ${FileExists} "$INSTDIR\uninstall.exe"
    ${GetParent} "$INSTDIR" $R5
    SetOutPath "$R5"
    RMDir "$INSTDIR"
    StrCpy $INSTDIR "$R5\${PECULE_DOSSIER}"
    SetOutPath "$INSTDIR"
  ${EndIf}
  Pop $R5
  Pop $R4
!macroend

; ${RESULTAT} vaut 1 si un programme en service tient ce fichier, 0 sinon. Demander à l'écrire suffit à le savoir :
; Windows le refuse (erreur 32) tant que le programme tourne — tout autre refus n'en dit rien. Rien n'est écrit.
!macro PECULE_TENU FICHIER RESULTAT
  StrCpy ${RESULTAT} 0
  ${If} ${FileExists} "${FICHIER}"
    StrCpy $R8 "${FICHIER}"
    System::Call 'kernel32::CreateFile(t R8, i 0x40000000, i 7, p 0, i 3, i 0, p 0) p .R8 ?e'
    Pop $R9
    ${If} $R8 P<> -1
      System::Call 'kernel32::CloseHandle(p R8)'
    ${ElseIf} $R9 = 32
      StrCpy ${RESULTAT} 1
    ${EndIf}
  ${EndIf}
!macroend

; Attend que plus rien ne tienne ce fichier : ${FOIS} fois un cinquième de seconde au plus.
!macro PECULE_ATTENDRE FICHIER FOIS
  StrCpy $R6 0
  ${Do}
    !insertmacro PECULE_TENU "${FICHIER}" $R7
    ${IfThen} $R7 = 0 ${|} ${ExitDo} ${|}
    IntOp $R6 $R6 + 1
    ${IfThen} $R6 > ${FOIS} ${|} ${ExitDo} ${|}
    Sleep 200
  ${Loop}
!macroend

; Ferme l'appli si elle tourne, puis attend que ses programmes aient rendu leurs fichiers. Avec une fenêtre, la
; question du modèle est posée d'abord, dans ses mots ; sans fenêtre ou pendant une mise à jour, rien n'est demandé
; — c'est l'appli elle-même qui a lancé l'installateur, ou quelqu'un qui a dit de ne rien demander.
!macro PECULE_FERMER
  Push $R4
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  !insertmacro PECULE_TENU "$INSTDIR\${MAINBINARYNAME}.exe" $R4
  ${If} $R4 = 1
    ${IfNot} ${Silent}
    ${AndIf} $PassiveMode != 1
      nsis_tauri_utils::StrReplace "$(appRunningOkKill)" "{{product_name}}" "${PRODUCTNAME}"
      Pop $R5
      ${If} ${Cmd} `MessageBox MB_OKCANCEL "$R5" IDCANCEL`
        nsis_tauri_utils::StrReplace "$(appRunning)" "{{product_name}}" "${PRODUCTNAME}"
        Pop $R5
        Abort "$R5"
      ${EndIf}
    ${EndIf}
    ; L'appli se ferme d'elle-même : elle ne rend la main qu'une fois son serveur et sa base arrêtés.
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --quitter' $R5
    !insertmacro PECULE_ATTENDRE "$INSTDIR\${MAINBINARYNAME}.exe" 25
    !insertmacro PECULE_TENU "$INSTDIR\${MAINBINARYNAME}.exe" $R4
    ${If} $R4 = 1
      ; Elle ne l'a pas fait (figée, ou ouverte sur un autre dossier de données) : arrêtée d'office. Son
      ; superviseur, qui voit partir la fenêtre, ferme la base : c'est lui qu'on attend ensuite.
      !insertmacro RestartManager_ShutdownFile "$INSTDIR\${MAINBINARYNAME}.exe" $R5
      !insertmacro PECULE_ATTENDRE "$INSTDIR\${MAINBINARYNAME}.exe" 50
    ${EndIf}
  ${EndIf}
  !insertmacro PECULE_ATTENDRE "$INSTDIR\node\node.exe" 450
  !insertmacro PECULE_ATTENDRE "$INSTDIR\mysql\bin\mysqld.exe" 450
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  Pop $R4
!macroend

; Avant d'installer : le dossier, l'appli fermée, puis la version en place retirée par son propre désinstallateur
; (« /UPDATE » : raccourcis et réglages gardés ; « _?= » : il travaille sur place et rend la main quand il a fini).
!macro NSIS_HOOK_PREINSTALL
  !insertmacro PECULE_SANS_ACCENT
  !insertmacro PECULE_FERMER
  ${If} ${FileExists} "$INSTDIR\uninstall.exe"
    Push $R5
    ExecWait '"$INSTDIR\uninstall.exe" /S /UPDATE _?=$INSTDIR' $R5
    Pop $R5
  ${EndIf}
!macroend

; Avant de désinstaller : l'appli fermée, sans quoi ses programmes resteraient en service dans un dossier vidé.
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PECULE_FERMER
!macroend
