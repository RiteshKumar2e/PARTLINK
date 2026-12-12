import { forwardRef } from 'react';

/**
 * Spam trap for public forms: an input people never see or reach (off-screen, skipped by keyboard and
 * screen readers) but form-filling bots tend to complete. The server discards submissions that fill it.
 */
export const HoneypotField = forwardRef<HTMLInputElement>(function HoneypotField(_props, ref) {
  return (
    <div className="hp-field" aria-hidden="true">
      <label>
        Company website
        <input ref={ref} type="text" name="company_url" tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
});
