interface FeedbackLinkProps {
  prominent: boolean;
  alreadyReported: boolean;
  disabled: boolean;
  onReport: () => void;
}

export function FeedbackLink({
  prominent,
  alreadyReported,
  disabled,
  onReport,
}: FeedbackLinkProps) {
  if (alreadyReported) {
    return (
      <p className="feedback muted">Ya avisaste de esta página hoy. Gracias.</p>
    );
  }

  return (
    <div className={`feedback ${prominent ? 'prominent' : ''}`}>
      <button type="button" className="linkish" disabled={disabled} onClick={onReport}>
        {prominent ? 'Esta página no se leyó bien' : '¿Los datos no son correctos?'}
      </button>
      <p className="muted">
        Abre un formulario. No se envía nada solo y se quitan tokens de la URL.
      </p>
    </div>
  );
}
