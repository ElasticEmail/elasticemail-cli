import { Args } from '@oclif/core';
import { BaseCommand } from '../../lib/base-command.js';
import { withSpinner } from '../../ui/spinner.js';
import type { DomainDetail } from '../../api/types.js';

function mark(value: unknown): string {
  if (value === true) return '✓ verified';
  if (value === false) return '✗ not verified';
  return '-';
}

export default class DomainsGet extends BaseCommand<typeof DomainsGet> {
  static override summary = 'Show one sender domain with its verification details.';

  static override examples = [
    '<%= config.bin %> domains get yourdomain.com',
    '<%= config.bin %> domains get yourdomain.com --json',
  ];

  static override args = {
    domain: Args.string({ description: 'Domain name.', required: true }),
  };

  async run(): Promise<DomainDetail> {
    const { client } = this.requireClient();

    let domain: DomainDetail;
    try {
      const task = client.getDomain(this.args.domain);
      domain = this.interactive ? await withSpinner('Loading domain…', task) : await task;
    } catch (err) {
      this.fail(err);
    }

    if (this.jsonEnabled()) {
      return domain;
    }

    this.log(`Domain:   ${domain.Name ?? this.args.domain}`);
    this.log(`SPF:      ${mark(domain.Dns?.Spf)}`);
    this.log(`DKIM:     ${mark(domain.Dns?.Dkim)}`);
    this.log(`MX:       ${mark(domain.Dns?.Mx)}`);
    this.log(`DMARC:    ${mark(domain.Dns?.Dmarc)}`);
    if (domain.Tracking?.Status) this.log(`Tracking: ${domain.Tracking.Status}`);
    // v5 has no VerificationStatus; RequiresVerification is its closest field.
    if (domain.RequiresVerification !== undefined) {
      this.log(
        `Status:   ${domain.RequiresVerification ? 'Requires verification' : 'Verified'}`,
      );
    }
    if (domain.IsDefault) this.log('This is the default sender domain.');

    return domain;
  }
}
