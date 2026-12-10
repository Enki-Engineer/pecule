; Accroches de l'installateur de Pécule pour Windows (bundle > windows > nsis > installerHooks).
;
; Le modèle de Tauri inclut ce fichier tel quel, avant ses propres définitions : une fonction écrite ici ne connaît
; ni ${PRODUCTNAME}, ni les variables du modèle, ni son greffon — elle dit $(^Name), le nom que porte l'installateur.
; Les macros NSIS_HOOK_*, elles, ne sont dépliées que dans les sections : elles connaissent tout.
;
; Sept choses que le modèle ne fait pas, et qu'il faut à Pécule :
;
;  1. Le dossier de l'appli s'écrit sans accent. Le modèle propose le nom du produit ; or MySQL pour Windows ne lit
;     un chemin que dans les lettres que connaît le système : « Pécule » passe sur un Windows français, pas sur un
;     Windows grec ou japonais. Le dossier s'appelle donc « Pecule.org », sans accent comme celui des données
;     (lieu.rs) — le nom affiché, lui, garde son accent partout (menu Démarrer, liste des applications).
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
;  4. Désinstallée, l'appli ne laisse pas ses notifications derrière elle. Le modèle retire ce que la barre des
;     tâches gardait sous son identifiant (« DeleteAppUserModelId » : la liste de raccourcis que l'appli lui
;     donne, liste.rs, s'en va ainsi — l'essai de l'installateur le contrôle), pas ce que le centre de
;     notifications range sous lui : il garderait les siennes, dont le clic n'ouvre plus rien. L'appli sait les
;     retirer (« --oublier-notifications », notifications.rs) ; une mise à jour les laisse, la liste aussi.
;
;  5. Le désinstallateur ne demande pas sa langue. Le modèle ne pose pas la question à l'installation (NSIS prend
;     la langue de Windows), mais son désinstallateur relit dans le registre celle de l'installation, et la
;     demande s'il ne l'y trouve pas : une boîte « Installer Language », en anglais. Or NSIS ne la note qu'en
;     quittant la page des fichiers (« MUI_LANGDLL_SAVELANGUAGE »), qu'une installation sans fenêtre (« /S ») ne
;     montre pas — relevé le 05/12/2026 : une appli installée ainsi, puis désinstallée par ses fenêtres, ouvrait
;     d'abord cette boîte. L'accroche note la langue elle-même, là où le désinstallateur la relit.
;
;  6. Désinstallée, l'appli ne reste pas inscrite à l'ouverture de session. C'est l'appli qui s'y inscrit, à la
;     demande de la personne (« Ouvrir Pécule à l'ouverture de session », ouverture.rs) : une commande dans le
;     registre du compte, que Windows lancerait encore à chaque session — vers un programme qui n'est plus là. Elle
;     s'en va avec l'appli, et avec elle ce que Windows avait retenu si la personne l'y avait coupée ; une mise à
;     jour la laisse.
;
;  7. L'appli quitte le dossier de ses premières versions. Les versions 1.111.0 à 1.111.4 s'installaient dans
;     « Pecule », sous %LOCALAPPDATA% : c'est aussi le dossier où un autre logiciel du même nom range ses données,
;     et un compte peut porter les deux. L'appli s'installe désormais dans « Pecule.org », et plus rien ne
;     s'installe dans l'ancien dossier : la version qui s'y trouve est retirée par son propre désinstallateur, qui
;     ne retire que ses fichiers, un à un — puis le dossier, seulement s'il est vide : ce qu'un autre logiciel y
;     garde n'est jamais touché. Ce qui désignait l'appli là-bas la suit : ses raccourcis, que ni une mise à jour
;     ni le modèle ne refont, et sa commande d'ouverture de session ; la liste de raccourcis de la barre des
;     tâches, dont chaque tâche lançait le programme de là-bas, est retirée — l'appli la redonne en s'ouvrant.
;
; Rien ici ne touche aux données du foyer (%APPDATA%\Pecule) : elles ne s'effacent que depuis l'appli.

; Le dossier de l'appli, sous %LOCALAPPDATA%.
!define PECULE_DOSSIER "Pecule.org"
; Celui que Pécule a quitté (point 7) : plus rien ne s'y installe.
!define PECULE_DOSSIER_QUITTE "Pecule"

; L'ouverture de session : le nom de la valeur de Pécule, et les deux clés du registre du compte où elle s'écrit —
; ce que Windows lance, ce qu'il retient de ce que la personne y coupe. Les mêmes que dans ouverture.rs.
!define PECULE_OUVERTURE "Pecule"
!define PECULE_LANCEMENTS "Software\Microsoft\Windows\CurrentVersion\Run"
!define PECULE_RETENUS "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

; Le dossier proposé, avant la première page : celui où l'appli ira vraiment. Une installation déjà en place garde
; le sien (le modèle l'a relu dans le registre) — sauf dans le dossier quitté, d'où elle part pour le nouveau ; un
; dossier choisi à la main sur la page est pris tel quel, sauf le dossier quitté lui aussi (PECULE_QUITTER_L_ANCIEN_DOSSIER).
!define MUI_CUSTOMFUNCTION_GUIINIT PeculeDossier
Function PeculeDossier
  StrCmp $INSTDIR "$LOCALAPPDATA\${PECULE_DOSSIER_QUITTE}" nouveau
  StrCmp $INSTDIR "$LOCALAPPDATA\$(^Name)" 0 garde
  IfFileExists "$INSTDIR\uninstall.exe" garde
  nouveau:
    StrCpy $INSTDIR "$LOCALAPPDATA\${PECULE_DOSSIER}"
  garde:
FunctionEnd

; Le dossier qui porte le nom du produit devient « Pecule.org » — pour une installation sans fenêtre, qui n'a pas vu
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

; ${RESULTAT} vaut 1 si l'appli est ouverte : son programme tenu sans interruption, huit fois de suite en sept
; dixièmes de seconde. Un seul coup d'œil ne suffit pas : dans les secondes qui suivent une installation, un service
; de Windows — l'inventaire de compatibilité des programmes, « InventorySvc » — ouvre ce fichier par rafales de
; quelques centièmes de seconde (relevé le 05/12/2026 sur Windows 11), et l'installateur demandait alors de fermer
; une appli qui ne tournait pas. Une appli ouverte, elle, ne lâche jamais son programme.
!macro PECULE_OUVERTE RESULTAT
  StrCpy $R6 0
  ${Do}
    !insertmacro PECULE_TENU "$INSTDIR\${MAINBINARYNAME}.exe" ${RESULTAT}
    ${IfThen} ${RESULTAT} = 0 ${|} ${ExitDo} ${|}
    IntOp $R6 $R6 + 1
    ${IfThen} $R6 >= 8 ${|} ${ExitDo} ${|}
    Sleep 100
  ${Loop}
!macroend

; Attend que Windows ne compte plus personne sur le programme de l'appli : six fois de suite à un dixième de
; seconde d'écart, dix secondes au plus. C'est la question que le modèle pose sitôt l'accroche finie
; (« CheckIfAppIsRunning », par le gestionnaire de redémarrage de Windows), posée ici dans ses termes — et il
; s'arrête, ou demande de fermer l'appli, dès qu'il y trouve quelqu'un. Or deux choses y passent sans que l'appli
; tourne (relevé le 05/12/2026) : le lancement que l'accroche vient de faire (« --quitter »,
; « --oublier-notifications »), encore compté un instant après sa fin, et les rafales de l'inventaire de Windows,
; décrites plus haut, qu'il ne peut pas fermer : la désinstallation s'arrêtait sur « Autorisations insuffisantes
; pour fermer Pécule ». Une accalmie, et non un instant : les rafales reviennent plusieurs fois par seconde tant
; que l'inventaire dure. Chaque accroche finit par cette attente ; sans programme en place, elle ne dure pas.
!macro PECULE_LIBRE
  Push $0
  Push $1
  Push $2
  Push $3
  Push $R0
  Push $R6
  Push $R7
  Push $R8
  StrCpy $R6 0
  StrCpy $R8 0
  ${DoWhile} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    StrCpy $R7 0
    !insertmacro RestartManager_StartSession $R0
    ${If} $R0 != ""
      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
      ${If} $0 = 0
        System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i .r2, p 0, *i .r3) i .r0'
        ; 234 (« ERROR_MORE_DATA ») : il y a quelqu'un ; 0 : personne.
        ${IfThen} $0 = 234 ${|} StrCpy $R7 1 ${|}
      ${EndIf}
      !insertmacro RestartManager_EndSession $R0
    ${EndIf}
    ${If} $R7 = 0
      IntOp $R8 $R8 + 1
      ${IfThen} $R8 >= 6 ${|} ${ExitDo} ${|}
    ${Else}
      StrCpy $R8 0
    ${EndIf}
    IntOp $R6 $R6 + 1
    ${IfThen} $R6 >= 100 ${|} ${ExitDo} ${|}
    Sleep 100
  ${Loop}
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R0
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; Retire le programme de l'appli, une fois qu'elle est fermée. C'est sur ce fichier que le modèle demande, sitôt
; l'accroche finie, si l'appli tourne encore (« CheckIfAppIsRunning ») — d'un seul coup d'œil. Or l'accalmie
; attendue ci-dessus ne dit rien de l'instant d'après : un service de Windows qui rouvre le fichier à ce moment-là
; (l'inventaire de compatibilité, un antivirus — des programmes que l'installateur n'a pas le droit de fermer) lui
; fait répondre oui, et il s'arrête sans rien demander : « Désinstallation interrompue », « Autorisations
; insuffisantes pour fermer Pécule » (relevé le 06/12/2026 : une fois sur trois passages, sur le désinstallateur
; joué avec ses fenêtres quelques secondes après une installation). Un fichier retiré, lui, n'est tenu par
; personne : entre l'accroche et la question, plus rien ne peut changer. Tant que quelqu'un le tient, le retrait
; est redemandé — cinq secondes au plus : une rafale dure quelques centièmes de seconde. Une appli vraiment
; ouverte ne se laisse pas retirer : la question du modèle vaut alors, comme avant. C'est ce que le modèle allait
; faire de ce fichier l'instant d'après — le retirer, ou le remplacer.
!macro PECULE_SANS_PROGRAMME
  Push $R6
  StrCpy $R6 0
  ${DoWhile} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Delete "$INSTDIR\${MAINBINARYNAME}.exe"
    ${IfNot} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      ${ExitDo}
    ${EndIf}
    IntOp $R6 $R6 + 1
    ${IfThen} $R6 >= 50 ${|} ${ExitDo} ${|}
    Sleep 100
  ${Loop}
  Pop $R6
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
  !insertmacro PECULE_OUVERTE $R4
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

; Quitte le dossier des premières versions (point 7), avant que rien soit posé. Plus rien ne s'y installe : une
; installation qui y allait — sans fenêtre, le modèle y reprend le dossier noté au registre ; ou choisi à la main —
; va dans le nouveau. Et la version de Pécule qui s'y trouve est retirée comme le serait une version en place :
; l'appli fermée par elle-même, puis son propre désinstallateur, sur place et en mode « mise à jour » — raccourcis,
; réglages et données gardés. Que Pécule y soit installé, c'est Windows qui le dit : le désinstallateur qu'il
; connaît à l'appli est celui de ce dossier, et il y est. Rien d'autre n'y est lancé ni retiré : un autre logiciel y
; range ses données. Le désinstallateur parti, il reste son propre fichier, qu'il ne peut pas retirer en
; travaillant sur place, puis le dossier — retiré s'il est vide, laissé tel quel sinon : aucun fichier qu'un autre
; logiciel y range n'est retiré, jamais. La liste de raccourcis que la barre des tâches gardait pour l'appli
; (liste.rs) part avec la version retirée : ses tâches lançaient le programme de ce dossier, et l'appli la redonne
; à Windows dès qu'elle s'ouvre. Si la version en place ne s'est pas laissé retirer (son désinstallateur dit un
; échec, ou son programme est encore là), l'installation se fait cette fois encore sur place, par la suite de
; l'accroche, comme avant : la question du modèle sur l'appli encore ouverte vaut alors, et le déménagement se
; refera à la version suivante. $R4 : le dossier quitté ; $R5 : où l'installation ira ; $R7 : où le modèle
; allait ; $R6 : ce que Windows connaît, puis la réponse du désinstallateur, puis « parti » si Pécule en est parti.
!macro PECULE_QUITTER_L_ANCIEN_DOSSIER
  Push $R4
  Push $R5
  Push $R6
  Push $R7
  StrCpy $R4 "$LOCALAPPDATA\${PECULE_DOSSIER_QUITTE}"
  StrCpy $R7 $INSTDIR
  StrCpy $R5 $INSTDIR
  ${If} $INSTDIR == $R4
    StrCpy $R5 "$LOCALAPPDATA\${PECULE_DOSSIER}"
  ${EndIf}
  ReadRegStr $R6 SHCTX "${UNINSTKEY}" "UninstallString"
  ${If} ${FileExists} "$R4\uninstall.exe"
    ${If} $R6 == "$\"$R4\uninstall.exe$\""
    ${OrIf} $R6 == "$R4\uninstall.exe"
      StrCpy $INSTDIR $R4
      !insertmacro PECULE_FERMER
      ClearErrors
      ExecWait '"$INSTDIR\uninstall.exe" /S /UPDATE _?=$INSTDIR' $R6
      ${If} ${Errors}
        StrCpy $R6 2
      ${EndIf}
      !insertmacro PECULE_SANS_PROGRAMME
      ${If} $R6 <> 0
      ${OrIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
        StrCpy $R5 $R4
        StrCpy $R6 ""
      ${Else}
        Delete "$INSTDIR\uninstall.exe"
        Push $0
        Push $1
        !insertmacro DeleteAppUserModelId
        Pop $1
        Pop $0
        StrCpy $R6 "parti"
      ${EndIf}
    ${Else}
      StrCpy $R6 ""
    ${EndIf}
  ${Else}
    StrCpy $R6 ""
  ${EndIf}
  StrCpy $INSTDIR $R5
  SetOutPath "$INSTDIR"
  ; Le dossier que le modèle venait de créer, si l'installation n'y va pas, et le dossier d'où Pécule vient de
  ; partir : retirés s'ils sont vides (« RMDir » sans « /r » ne retire rien d'autre). Un dossier qui porte encore
  ; quelque chose reste, tel quel.
  ${If} $R7 != $INSTDIR
    RMDir "$R7"
  ${EndIf}
  ${If} $R6 == "parti"
    RMDir "$R4"
  ${EndIf}
  Pop $R7
  Pop $R6
  Pop $R5
  Pop $R4
!macroend

; Avant d'installer : le dossier, l'appli fermée, puis la version en place retirée par son propre désinstallateur
; (« /UPDATE » : raccourcis et réglages gardés ; « _?= » : il travaille sur place et rend la main quand il a fini).
; S'il n'a pas pu la retirer — un désinstallateur déjà publié ne se corrige plus —, le modèle demande ensuite si
; elle tourne encore : l'accroche retire le programme resté (PECULE_SANS_PROGRAMME), que le modèle va remplacer,
; et finit par l'accalmie pour le cas où il ne s'est pas laissé retirer.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro PECULE_SANS_ACCENT
  !insertmacro PECULE_QUITTER_L_ANCIEN_DOSSIER
  !insertmacro PECULE_FERMER
  ${If} ${FileExists} "$INSTDIR\uninstall.exe"
    Push $R5
    ExecWait '"$INSTDIR\uninstall.exe" /S /UPDATE _?=$INSTDIR' $R5
    Pop $R5
  ${EndIf}
  !insertmacro PECULE_SANS_PROGRAMME
  !insertmacro PECULE_LIBRE
!macroend

; Un raccourci qui lance encore le programme du dossier quitté ($R4) lance celui de l'appli, depuis son dossier —
; et prend son icône, s'il nommait celle du programme quitté. Le raccourci est relu, corrigé et récrit, sans rien
; perdre de ce qu'il porte — l'identifiant sous lequel Windows connaît l'appli, par quoi sa fenêtre rejoint l'icône
; épinglée. Un raccourci qui lance autre chose n'est pas touché. $0 à $3 : pris par les macros du modèle ; $R5 :
; sa réponse.
!macro PECULE_SUIVRE RACCOURCI
  ${If} ${FileExists} "${RACCOURCI}"
    !insertmacro IsShortcutTarget "${RACCOURCI}" "$R4"
    Pop $R5
    ${If} $R5 = 1
      !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
      ${If} $0 P<> 0
        ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
        ${If} $1 P<> 0
          ${IPersistFile::Load} $1 '("${RACCOURCI}", ${STGM_READWRITE})'
          ${IShellLink::SetPath} $0 '(w "$INSTDIR\${MAINBINARYNAME}.exe")'
          ${IShellLink::SetWorkingDirectory} $0 '(w "$INSTDIR")'
          ${IShellLink::GetIconLocation} $0 '(.r2, ${MAX_PATH}, .r3)'
          ${If} $2 == $R4
            ${IShellLink::SetIconLocation} $0 '(w "$INSTDIR\${MAINBINARYNAME}.exe", r3)'
          ${EndIf}
          ${IPersistFile::Save} $1 '("${RACCOURCI}",1)'
          ${IUnknown::Release} $1 ""
        ${EndIf}
        ${IUnknown::Release} $0 ""
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Ce qui désignait l'appli dans le dossier quitté la suit dans le sien (point 7). Ses raccourcis d'abord — menu
; Démarrer, bureau, et ceux que la personne a épinglés à la barre des tâches, que Windows garde à part : une mise
; à jour ne les refait pas, et le modèle ne refait jamais ceux de la barre des tâches. Puis sa commande d'ouverture
; de session (ouverture.rs) : le programme qu'elle lance change, ce qui le suit est gardé tel quel — et ce que
; Windows a retenu si la personne l'y a coupée ne bouge pas. Sans cela, Windows lancerait à chaque session un
; programme qui n'est plus là, et l'appli, qui ne reconnaît que sa propre commande, se dirait non inscrite.
!macro PECULE_FAIRE_SUIVRE
  ${If} $INSTDIR != "$LOCALAPPDATA\${PECULE_DOSSIER_QUITTE}"
    Push $0
    Push $1
    Push $2
    Push $3
    Push $R4
    Push $R5
    Push $R6
    Push $R7
    Push $R8
    StrCpy $R4 "$LOCALAPPDATA\${PECULE_DOSSIER_QUITTE}\${MAINBINARYNAME}.exe"
    !if "${STARTMENUFOLDER}" != ""
      !insertmacro PECULE_SUIVRE "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
    !endif
    !insertmacro PECULE_SUIVRE "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    !insertmacro PECULE_SUIVRE "$DESKTOP\${PRODUCTNAME}.lnk"
    FindFirst $R6 $R7 "$QUICKLAUNCH\User Pinned\TaskBar\*.lnk"
    ${DoWhile} $R7 != ""
      !insertmacro PECULE_SUIVRE "$QUICKLAUNCH\User Pinned\TaskBar\$R7"
      FindNext $R6 $R7
    ${Loop}
    FindClose $R6
    ReadRegStr $R5 HKCU "${PECULE_LANCEMENTS}" "${PECULE_OUVERTURE}"
    StrCpy $R6 "$\"$R4$\""
    StrLen $R7 $R6
    StrCpy $R8 $R5 $R7
    ${If} $R8 == $R6
      StrCpy $R8 $R5 "" $R7
      WriteRegStr HKCU "${PECULE_LANCEMENTS}" "${PECULE_OUVERTURE}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\"$R8"
    ${EndIf}
    Pop $R8
    Pop $R7
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  ${EndIf}
!macroend

; Après l'installation : la langue de l'installateur, notée là où son désinstallateur la relit
; (« MUI_UNGETLANGUAGE »). Avec ses fenêtres, NSIS l'écrit lui-même un instant plus tard : la même valeur, au
; même endroit. Si le modèle ne disait plus où il la garde, la fabrication s'arrêterait ici plutôt que de se taire.
; Puis ce qui désignait l'appli dans le dossier quitté la suit (PECULE_FAIRE_SUIVRE).
!macro NSIS_HOOK_POSTINSTALL
  !ifdef MUI_LANGDLL_REGISTRY_ROOT & MUI_LANGDLL_REGISTRY_KEY & MUI_LANGDLL_REGISTRY_VALUENAME
    WriteRegStr "${MUI_LANGDLL_REGISTRY_ROOT}" "${MUI_LANGDLL_REGISTRY_KEY}" "${MUI_LANGDLL_REGISTRY_VALUENAME}" $LANGUAGE
  !else
    !error "Le modèle de Tauri ne dit plus où il garde la langue de l'installateur (MUI_LANGDLL_REGISTRY_*)."
  !endif
  !insertmacro PECULE_FAIRE_SUIVRE
!macroend

; L'appli s'en va-t-elle pour de bon ? Pas pendant une mise à jour (« /UPDATE »). Ni quand l'installateur d'une
; autre version vient de lancer ce désinstallateur pour la poser dans l'instant : la page « une autre version est
; installée » du modèle le lance sur place (« _?= »), avec ses fenêtres et sans « /UPDATE » (PageLeaveReinstall),
; puis installe — le programme tourne alors depuis le dossier de l'appli. Lancé par la personne (Paramètres →
; Applications), c'est une copie qui tourne, depuis le dossier temporaire ; lancé sur place sans fenêtre
; (« /S _?= » : un outil qui attend sa fin), l'appli s'en va bien. $R6 : 1 si elle s'en va pour de bon.
!macro PECULE_POUR_DE_BON
  StrCpy $R6 1
  ${If} $UpdateMode = 1
    StrCpy $R6 0
  ${ElseIf} $EXEDIR == $INSTDIR
    ${IfNot} ${Silent}
      StrCpy $R6 0
    ${EndIf}
  ${EndIf}
!macroend

; Avant de désinstaller : l'appli fermée, sans quoi ses programmes resteraient en service dans un dossier vidé.
; Puis, si l'appli s'en va pour de bon (PECULE_POUR_DE_BON), elle retire du centre de notifications ce qu'elle y a
; laissé (« --oublier-notifications », notifications.rs) : Windows garde les notifications d'une appli partie, et
; leur clic, une adresse que plus rien n'ouvre, ne mènerait nulle part. Ce lancement n'ouvre rien.
; Elle n'est plus lancée à l'ouverture de session non plus : sa commande quitte le registre du compte. Remplacée
; par une autre version, elle garde l'un et l'autre : un réglage de la personne ne se perd pas en chemin.
; Le modèle demande aussitôt après si l'appli tourne encore : l'accroche retire d'abord son programme — plus rien
; ne le lancera, et le modèle allait le retirer — (PECULE_SANS_PROGRAMME), puis finit par l'accalmie (PECULE_LIBRE).
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PECULE_FERMER
  Push $R6
  !insertmacro PECULE_POUR_DE_BON
  ${If} $R6 = 1
    ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      Push $R5
      ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --oublier-notifications' $R5
      Pop $R5
    ${EndIf}
    DeleteRegValue HKCU "${PECULE_LANCEMENTS}" "${PECULE_OUVERTURE}"
    DeleteRegValue HKCU "${PECULE_RETENUS}" "${PECULE_OUVERTURE}"
  ${EndIf}
  Pop $R6
  !insertmacro PECULE_SANS_PROGRAMME
  !insertmacro PECULE_LIBRE
!macroend
