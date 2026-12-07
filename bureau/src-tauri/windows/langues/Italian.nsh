; Textes de l'installateur de Pécule : ceux du modèle de Tauri (étiquette tauri-cli-v2.13.0), repris ici parce que la
; case du désinstallateur y disait « supprimer les données de l'application » alors qu'elle ne retire que ce que la
; fenêtre gardait (session, cache) — jamais le Pécule de l'ordinateur, qui ne s'efface que depuis l'appli. Le refus
; de fermer l'appli y dit aussi quoi faire quand elle est déjà fermée : un service de Windows tient parfois son
; programme un instant (accroches.nsh). Le fichier remplace celui du modèle : une chaîne que Tauri ajoute à son
; modèle s'ajoute ici, dans les cinq langues (un essai du dépôt compare leurs clés).
LangString addOrReinstall ${LANG_ITALIAN} "Aggiungi/reinstalla componenti"
LangString alreadyInstalled ${LANG_ITALIAN} "Programma già installato"
LangString alreadyInstalledLong ${LANG_ITALIAN} "${PRODUCTNAME} ${VERSION} è già installato.$\nPer continuare scegli l'operazione da eseguire e seleziona 'Avanti'."
LangString appRunning ${LANG_ITALIAN} "{{product_name}} è in esecuzione!$\nChiudi {{product_name}} e riprova."
LangString noPermissionToCloseApp ${LANG_ITALIAN} "Windows non permette di chiudere {{product_name}}. Chiudilo e riprova; se è già chiuso, riprova tra qualche secondo."
LangString appRunningOkKill ${LANG_ITALIAN} "{{product_name}} è in esecuzione!$\nPer chiudere {{product_name}} seleziona 'OK'"
LangString chooseMaintenanceOption ${LANG_ITALIAN} "Scegli l'operazione di manutenzione da eseguire."
LangString chooseHowToInstall ${LANG_ITALIAN} "Scegli come vuoi installare ${PRODUCTNAME}."
LangString createDesktop ${LANG_ITALIAN} "Crea collegamento programma sul desktop"
LangString dontUninstall ${LANG_ITALIAN} "Non disinstallare"
LangString dontUninstallDowngrade ${LANG_ITALIAN} "Non disinstallare (per questo installer il downgrade senza la disinstallazione è disabilitato)"
LangString failedToKillApp ${LANG_ITALIAN} "Impossibile chiudere {{product_name}}.$\nChiudi {{product_name}} e poi riprova"
LangString installingWebview2 ${LANG_ITALIAN} "Installazione WebView2..."
LangString newerVersionInstalled ${LANG_ITALIAN} "È già installata una versione più recente di ${PRODUCTNAME}!$\nNon è consigliato installare una versione più vecchia.$\nSe vuoi comunque procedere, è meglio prima disinstallare la versione attuale.$\nPer continuare scegli l'operazione da eseguire e seleziona 'Avanti'."
LangString older ${LANG_ITALIAN} "più vecchia"
LangString olderOrUnknownVersionInstalled ${LANG_ITALIAN} "Nel sistema è installata una versione $ExistingVersionKind di ${PRODUCTNAME}.$\nPrima di procedere all'installazione è consigliabile disinstallare la versione attuale.$\nPer continuare scegli l'operazione da eseguire e seleziona 'Avanti'."
LangString silentDowngrades ${LANG_ITALIAN} "Per questo installer i downgrade sono disabilitati , impossibile procedere con l'installer silenzioso, usa invece l'installer con interfaccia grafica.$\n"
LangString unableToUninstall ${LANG_ITALIAN} "Impossibile disinstallare!"
LangString uninstallApp ${LANG_ITALIAN} "Disinstalla ${PRODUCTNAME}"
LangString uninstallBeforeInstalling ${LANG_ITALIAN} "Disinstalla prima di installare"
LangString unknown ${LANG_ITALIAN} "sconosciuta"
LangString webview2AbortError ${LANG_ITALIAN} "Errore nell'installazione di WebView2!$\nL'app non può funzionare senza.$\nProva a riavviare l'installer."
LangString webview2DownloadError ${LANG_ITALIAN} "Errore: il download di WebView2 è fallito - $Webview2DownloadResult"
LangString webview2DownloadSuccess ${LANG_ITALIAN} "Download bootstrapper WebView2 completato"
LangString webview2Downloading ${LANG_ITALIAN} "Download bootstrapper WebView2..."
LangString webview2InstallError ${LANG_ITALIAN} "Errore: l'installazione di WebView2 è fallita con codice errore $Webview2InstallExitCode"
LangString webview2InstallSuccess ${LANG_ITALIAN} "WebView2 installato correttamente"
LangString deleteAppData ${LANG_ITALIAN} "Cancella anche la sessione e la cache della finestra (i dati di Pécule restano)"
