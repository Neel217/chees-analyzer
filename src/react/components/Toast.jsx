import { useStore } from '../../state/store.js';
import { toastStore } from '../../state/toast.js';

export function Toast() {
  const { message } = useStore(toastStore);
  return (
    <div className="toast" role="status" aria-live="polite" hidden={!message}>
      {message}
    </div>
  );
}
