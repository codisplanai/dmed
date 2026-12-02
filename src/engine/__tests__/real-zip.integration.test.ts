import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { processBatchInputs, type BatchFileInput } from '../batch';

const cwd = (globalThis as { process?: { cwd(): string } }).process?.cwd() ?? '.';
const zipPath = resolve(cwd, 'planilhadmedparateste.zip');

describe.skipIf(!existsSync(zipPath))('real-zip integration (anonymized structural assertions)', () => {
  it('matches spec section 6 counts, cents, presence flags, and review flags on all 9 notes', async () => {
    const buffer = readFileSync(zipPath);
    const zip = await JSZip.loadAsync(buffer);

    const inputs: BatchFileInput[] = [];
    for (const entry of Object.values(zip.files)) {
      if (
        !entry.dir &&
        !entry.name.startsWith('__MACOSX/') &&
        !entry.name.includes('/__MACOSX/') &&
        entry.name.toLowerCase().endsWith('.xml')
      ) {
        inputs.push({ name: entry.name, content: await entry.async('string') });
      }
    }

    const result = processBatchInputs(inputs);

    expect(result.errors).toEqual([]);
    expect(result.stats.notasValidas).toBe(9);
    expect(result.stats.notasIgnoradas).toBe(0);
    expect(result.stats.valorTotalCents).toBe(1138000);

    const byNota = (nota: string) => result.rows.filter((r) => r.nota === nota);

    // Note 8: 1 titular row
    const n8 = byNota('8');
    expect(n8).toHaveLength(1);
    expect(n8[0].valorTitularCents).toBe(127000);
    expect(n8[0].nomeDependente).toBeUndefined();

    // Note 9: 1 dependent row with full info and valor_total_atribuido
    const n9 = byNota('9');
    expect(n9).toHaveLength(1);
    expect(n9[0].nomeDependente).toBeDefined();
    expect(n9[0].cpfDependente).toBeDefined();
    expect(n9[0].nascDependente).toBeDefined();
    expect(n9[0].valorDependenteCents).toBe(190000);
    expect(n9[0].flags).toContain('valor_total_atribuido');

    // Note 11: 1 dependent row (doctor excluded)
    const n11 = byNota('11');
    expect(n11).toHaveLength(1);
    expect(n11[0].nomeDependente).toBeDefined();
    expect(n11[0].cpfDependente).toBeDefined();
    expect(n11[0].nascDependente).toBeDefined();
    expect(n11[0].valorDependenteCents).toBe(48000);
    expect(n11[0].flags).toContain('valor_total_atribuido');

    // Note 48: 2 dependent rows (50000, 50000)
    const n48 = byNota('48');
    expect(n48).toHaveLength(2);
    expect(n48[0].valorDependenteCents).toBe(50000);
    expect(n48[0].cpfDependente).toBeUndefined();
    expect(n48[0].nascDependente).toBeDefined();
    expect(n48[1].valorDependenteCents).toBe(50000);
    expect(n48[1].cpfDependente).toBeDefined();
    expect(n48[1].nascDependente).toBeDefined();

    // Note 50: 3 rows (titular 114000 + 2 dependents without value), all flagged multiplos_sem_valor
    const n50 = byNota('50');
    expect(n50).toHaveLength(3);
    expect(n50[0].valorTitularCents).toBe(114000);
    expect(n50[0].nomeDependente).toBeUndefined();
    expect(n50[1].valorDependenteCents).toBeUndefined();
    expect(n50[1].cpfDependente).toBeDefined();
    expect(n50[2].valorDependenteCents).toBeUndefined();
    expect(n50[2].cpfDependente).toBeDefined();
    expect(n50.every((r) => r.flags.includes('multiplos_sem_valor'))).toBe(true);

    // Note 72: 2 dependent rows (77000 with CPF, 16000 without CPF + with nasc)
    const n72 = byNota('72');
    expect(n72).toHaveLength(2);
    expect(n72[0].valorDependenteCents).toBe(77000);
    expect(n72[0].cpfDependente).toBeDefined();
    expect(n72[1].valorDependenteCents).toBe(16000);
    expect(n72[1].cpfDependente).toBeUndefined();
    expect(n72[1].nascDependente).toBeDefined();

    // Note 228: 1 dependent row
    const n228 = byNota('228');
    expect(n228).toHaveLength(1);
    expect(n228[0].valorDependenteCents).toBe(95000);
    expect(n228[0].cpfDependente).toBeDefined();
    expect(n228[0].nascDependente).toBeDefined();
    expect(n228[0].flags).toContain('valor_total_atribuido');

    // Note 238: 1 titular row
    const n238 = byNota('238');
    expect(n238).toHaveLength(1);
    expect(n238[0].valorTitularCents).toBe(190000);
    expect(n238[0].nomeDependente).toBeUndefined();

    // Note 313: 4 rows (3 dependents + 1 titular 14000 with rateio_diferenca)
    const n313 = byNota('313');
    expect(n313).toHaveLength(4);
    expect(n313.slice(0, 3).map((r) => r.valorDependenteCents)).toEqual([14000, 139000, 14000]);
    expect(n313[3].valorTitularCents).toBe(14000);
    expect(n313[3].nomeDependente).toBeUndefined();
    expect(n313[3].flags).toContain('rateio_diferenca');
  });
});
