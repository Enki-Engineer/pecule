# Joue un installateur ou un désinstallateur NSIS avec ses fenêtres, sans personne devant l'écran : à chaque page,
# dit ce qu'elle porte (titre, textes, boutons, cases), en garde une image, puis touche son bouton par défaut.
#
#   pages.ps1 -Programme <exe> -Sortie <dossier des images> [-Delai 240]
#   $env:PECULE_PAGES_COCHER : une case dont le texte contient ces mots est cochée avant de passer sa page.
#
# Il écrit une ligne JSON par fait : { lance }, { page, a, titre, programme, elements, image }, { case, cochee },
# { touche, page }, puis { fin : { secondes, pages, sorti, code, restes, arretes } }. Lu par installerPages
# (systeme.mjs). Les fenêtres jouées sont celles du programme lancé, de ce qu'il lance et de la copie qu'un
# désinstallateur NSIS fait de lui-même (« ~nsu….tmp ») — reconnues à leur programme, jamais à leur titre : une
# boîte qui ne porte pas le nom de l'appli (« Installer Language ») doit se voir, pas passer inaperçue.
#
# Ce fichier reste en ASCII hors de ses commentaires : PowerShell 5 lit un fichier sans marque d'ordre en ANSI.
param(
  [Parameter(Mandatory = $true)][string]$Programme,
  [Parameter(Mandatory = $true)][string]$Sortie,
  [int]$Delai = 240
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Pages {
  public delegate bool Rappel(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(Rappel r, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, Rappel r, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")] public static extern IntPtr Lire(IntPtr h, uint m, IntPtr w, StringBuilder l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  static string Texte(IntPtr h) { var s = new StringBuilder(2048); GetWindowText(h, s, s.Capacity); return s.ToString(); }
  static string Classe(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, s.Capacity); return s.ToString(); }
  // Le texte d'un champ de saisie (le dossier que propose l'installateur) n'est pas un titre : Windows ne le rend a
  // un autre programme que par le message WM_GETTEXT (0x000D).
  static string Saisie(IntPtr h) { var s = new StringBuilder(2048); Lire(h, 0x000D, (IntPtr)s.Capacity, s); return s.ToString(); }
  // Les boites de dialogue visibles du bureau : la fenetre d'un installateur NSIS et ses questions en sont.
  public static List<IntPtr> Boites() {
    var vues = new List<IntPtr>();
    EnumWindows((h, l) => { if (IsWindowVisible(h) && Classe(h) == "#32770") vues.Add(h); return true; }, IntPtr.Zero);
    return vues;
  }
  public static string TitreDe(IntPtr h) { return Texte(h); }
  public static uint ProcessusDe(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); return pid; }
  // Chaque element visible : poignee, identifiant, classe, style, actif, texte.
  public static List<object[]> Elements(IntPtr fenetre) {
    var vus = new List<object[]>();
    EnumChildWindows(fenetre, (h, l) => { if (IsWindowVisible(h)) vus.Add(new object[] { h, GetDlgCtrlID(h), Classe(h), GetWindowLong(h, -16), IsWindowEnabled(h), Classe(h) == "Edit" ? Saisie(h) : Texte(h) }); return true; }, IntPtr.Zero);
    return vus;
  }
}
'@
[void][Pages]::SetProcessDPIAware()
New-Item -ItemType Directory -Force -Path $Sortie | Out-Null
$cocher = [string]$env:PECULE_PAGES_COCHER
$BM_GETCHECK = 0x00F0; $BM_SETCHECK = 0x00F1; $WM_COMMAND = 0x0111

function Dire($fait) { [Console]::Out.WriteLine(($fait | ConvertTo-Json -Compress -Depth 6)); [Console]::Out.Flush() }

function Image($fenetre, $fichier) {
  $r = New-Object Pages+RECT
  [void][Pages]::GetWindowRect($fenetre, [ref]$r)
  $l = $r.Right - $r.Left; $h = $r.Bottom - $r.Top
  if ($l -le 0 -or $h -le 0) { return '' }
  $image = New-Object System.Drawing.Bitmap $l, $h
  $g = [System.Drawing.Graphics]::FromImage($image)
  $dc = $g.GetHdc()
  $ok = [Pages]::PrintWindow($fenetre, $dc, 2)
  if (-not $ok) { [void][Pages]::PrintWindow($fenetre, $dc, 0) }
  $g.ReleaseHdc($dc); $g.Dispose()
  $image.Save($fichier, [System.Drawing.Imaging.ImageFormat]::Png); $image.Dispose()
  return (Split-Path -Leaf $fichier)
}

# Une boîte déjà ouverte avant le lancement n'est pas à ce programme : on n'y touche pas.
$dejaLa = @([Pages]::Boites())
$debut = Get-Date
$p = Start-Process -FilePath $Programme -PassThru
$null = $p.Handle
Dire @{ lance = $p.Id }

# À qui est une fenêtre : au programme lancé, à ce qu'il a lancé, ou à la copie d'un désinstallateur NSIS.
$connus = @{}
function Programme-De([uint32]$id) {
  if ($connus.ContainsKey($id)) { return $connus[$id] }
  $dit = @{ notre = $false; nom = '' }
  if ($id -eq $p.Id) { $dit = @{ notre = $true; nom = (Split-Path -Leaf $Programme) } }
  else {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue
    if ($proc) {
      $chemin = [string]$proc.ExecutablePath
      $dit = @{ notre = (($chemin -ieq $Programme) -or ($chemin -like '*\~nsu*.tmp\*') -or ($proc.ParentProcessId -eq $p.Id)); nom = [string]$proc.Name }
    }
  }
  $connus[$id] = $dit
  return $dit
}
function Nos-Fenetres { @([Pages]::Boites() | Where-Object { ($dejaLa -notcontains $_) -and (Programme-De ([Pages]::ProcessusDe($_))).notre }) }
function Est-Case($e) { ([string]$e[2] -eq 'Button') -and ((([int]$e[3]) -band 0xF) -in 2, 3, 5, 6) }
function Voulue($e) { $cocher -and (Est-Case $e) -and ((([string]$e[5]) -replace '\s+', ' ').IndexOf($cocher, [StringComparison]::OrdinalIgnoreCase) -ge 0) }

$n = 0; $derniere = ''; $touchee = ''; $sansFenetre = 0; $fois = 0; $avant = ''; $quand = Get-Date
while (((Get-Date) - $debut).TotalSeconds -lt $Delai) {
  $fenetres = @(Nos-Fenetres)
  if ($fenetres.Count -eq 0) {
    $sansFenetre++
    # Plus de fenêtre depuis trois secondes, et le programme lancé a fini : c'est terminé. Un désinstallateur se
    # recopie ailleurs et rend la main aussitôt : sa fenêtre est attendue vingt secondes avant de conclure.
    if ($sansFenetre -ge 12 -and $p.HasExited -and $n -gt 0) { break }
    if ($sansFenetre -ge 80 -and $p.HasExited) { break }
    Start-Sleep -Milliseconds 250; continue
  }
  $sansFenetre = 0
  # La fenêtre du dessus : une question passe avant la page qui l'a posée.
  $fenetre = $fenetres[0]
  $elements = [Pages]::Elements($fenetre)
  $dits = @()
  foreach ($e in $elements) {
    $classe = [string]$e[2]; $texte = ([string]$e[5]) -replace '\s+', ' '
    if ($texte -eq '' -and $classe -ne 'Edit') { continue }
    $genre = $classe
    if ($classe -eq 'Button') { $style = ([int]$e[3]) -band 0xF; if ($style -in 2, 3, 5, 6) { $genre = 'case' } elseif ($style -in 4, 9) { $genre = 'choix' } elseif ($style -eq 7) { $genre = 'groupe' } else { $genre = 'bouton' } }
    $coche = $null
    if ($genre -in 'case', 'choix') { $coche = ([int][Pages]::SendMessage([IntPtr]$e[0], $BM_GETCHECK, [IntPtr]::Zero, [IntPtr]::Zero) -eq 1) }
    $dits += @{ genre = $genre; id = [int]$e[1]; coche = $coche; actif = [bool]$e[4]; texte = $texte }
  }
  $titre = [Pages]::TitreDe($fenetre)
  # La barre de progression et son texte changent sans cesse pendant la copie : la page se reconnaît à ses boutons.
  $cle = $titre + '|' + (($dits | Where-Object { $_.genre -in 'bouton', 'case', 'choix' } | ForEach-Object { $_.genre + '#' + $_.id + ':' + $_.actif + ':' + $_.texte }) -join '|')
  if ($cle -ne $derniere) {
    $n++
    # Le temps que la page se dessine : prise à l'instant où elle apparaît, son image est vide.
    Start-Sleep -Milliseconds 600
    $image = Image $fenetre (Join-Path $Sortie ('page-{0:00}.png' -f $n))
    Dire @{ page = $n; a = [int]((Get-Date) - $debut).TotalSeconds; titre = $titre; programme = (Programme-De ([Pages]::ProcessusDe($fenetre))).nom; elements = $dits; image = $image }
    $derniere = $cle
  }
  # Une page touchée qui est toujours là trois secondes après l'est de nouveau, cinq fois au plus.
  if ($cle -eq $touchee -and $fois -lt 5 -and ((Get-Date) - $quand).TotalSeconds -ge 3) { $touchee = '' }
  if ($cle -ne $touchee) {
    # La case demandée, puis le bouton par défaut (1 : Suivant, Installer, Fermer, OK) ; à défaut « Oui » (6).
    $cochees = 0
    foreach ($e in $elements) {
      if (-not (Voulue $e)) { continue }
      [void][Pages]::SendMessage([IntPtr]$e[0], $BM_SETCHECK, [IntPtr]1, [IntPtr]::Zero)
      Dire @{ case = (([string]$e[5]) -replace '\s+', ' '); cochee = ([int][Pages]::SendMessage([IntPtr]$e[0], $BM_GETCHECK, [IntPtr]::Zero, [IntPtr]::Zero) -eq 1); page = $n }
      $cochees++
    }
    $bouton = $elements | Where-Object { [string]$_[2] -eq 'Button' -and [int]$_[1] -eq 1 -and $_[4] } | Select-Object -First 1
    if (-not $bouton) { $bouton = $elements | Where-Object { [string]$_[2] -eq 'Button' -and [int]$_[1] -eq 6 -and $_[4] } | Select-Object -First 1 }
    if ($bouton) {
      # L'image d'après la case, avant de passer la page.
      if ($cochees) { [void](Image $fenetre (Join-Path $Sortie ('page-{0:00}-case.png' -f $n))) }
      Dire @{ touche = (([string]$bouton[5]) -replace '\s+', ' '); page = $n }
      # « WM_COMMAND » à la boîte qui porte le bouton — son identifiant et sa poignée — et non un clic (« BM_CLICK »),
      # qui ne fait rien sur un bureau que personne ne regarde.
      [void][Pages]::PostMessage([Pages]::GetParent([IntPtr]$bouton[0]), $WM_COMMAND, [IntPtr][int]$bouton[1], [IntPtr]$bouton[0])
      if ($cle -eq $avant) { $fois++ } else { $fois = 1; $avant = $cle }
      $touchee = $cle; $quand = Get-Date
    }
  }
  Start-Sleep -Milliseconds 300
}

# Ce qui reste ouvert à la fin est dit, puis arrêté : un installateur resté là garderait le dossier de l'appli.
$restes = @(Nos-Fenetres)
$titres = @($restes | ForEach-Object { [Pages]::TitreDe($_) })
$arretes = @()
foreach ($f in $restes) { $id = [Pages]::ProcessusDe($f); if ($arretes -notcontains $id) { $arretes += $id; Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } }
if (-not $p.HasExited) { $arretes += $p.Id; Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500 }
$code = $null
if ($p.HasExited) { $code = $p.ExitCode }
Dire @{ fin = @{ secondes = [int]((Get-Date) - $debut).TotalSeconds; pages = $n; sorti = $p.HasExited; code = $code; restes = $titres; arretes = $arretes } }
