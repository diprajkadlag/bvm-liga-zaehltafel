import { usePwaInstall } from '../../context/PwaInstallContext';
import { Button, IconButton } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { IconClose } from '../../design/icons';
import '../../design/report.css';

/** Offers installation quietly in one sentence: install or close. */
export function InstallAppBanner() {
  const {
    canPromptInstall,
    isIosSafari,
    isInstalled,
    isBannerDismissed,
    isIosHelpOpen,
    promptInstall,
    dismissBanner,
    openIosHelp,
    closeIosHelp,
  } = usePwaInstall();

  const showNotice =
    !isInstalled && !isBannerDismissed && (canPromptInstall || isIosSafari);

  return (
    <>
      {showNotice && (
        <aside
          aria-label="App installieren"
          className="install-note install-banner on-plate no-print"
        >
          <p className="install-banner__text">
            {canPromptInstall
              ? 'BVM Liga als App auf diesem Gerät installieren.'
              : 'BVM Liga auf den Home-Bildschirm legen.'}
          </p>
          <div className="install-banner__actions">
            {canPromptInstall ? (
              <Button onClick={() => void promptInstall()}>Installieren</Button>
            ) : (
              <Button onClick={openIosHelp}>So geht es</Button>
            )}
            <IconButton
              label="Hinweis schließen"
              icon={<IconClose />}
              onClick={dismissBanner}
            />
          </div>
        </aside>
      )}

      <Dialog
        open={isIosHelpOpen}
        onClose={closeIosHelp}
        title="Auf iPhone oder iPad installieren"
      >
        <ol className="grid list-decimal gap-3 pl-5">
          <li>Tippe unten in Safari auf das Symbol „Teilen“.</li>
          <li>Wähle „Zum Home-Bildschirm“.</li>
        </ol>
        <Button className="mt-6 w-full" onClick={closeIosHelp}>
          Verstanden
        </Button>
      </Dialog>
    </>
  );
}
