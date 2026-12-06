import * as fs from 'fs';
import { ParsedTransaction, StatementSummary, ExporterOptions } from '../core/types.js';

/**
 * Escapes XML/SGML special characters for OFX.
 */
function escapeOfx(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Formats ISO date YYYY-MM-DD into OFX date format YYYYMMDD120000.
 */
function formatOfxDate(isoDate: string): string {
  return isoDate.replace(/-/g, '') + '120000';
}

/**
 * Generates standard OFX 1.02 string for Credit Card transactions.
 *
 * @param transactions - List of parsed transactions
 * @param summary - Statement summary
 * @param options - Exporter options (skipPayments, etc.)
 * @returns OFX formatted SGML string
 */
export function generateOfx(
  transactions: ParsedTransaction[],
  summary?: Partial<StatementSummary>,
  options: ExporterOptions = {}
): string {
  const filtered = options.skipPayments
    ? transactions.filter((t) => !t.isPayment)
    : transactions;

  const now = new Date().toISOString().slice(0, 10).replace(/-/g, '') + '120000';
  const dates = filtered.map((t) => t.date).sort();
  const dtStart = dates.length > 0 ? formatOfxDate(dates[0]) : now;
  const dtEnd = dates.length > 0 ? formatOfxDate(dates[dates.length - 1]) : now;

  const isChecking = summary?.accountType === 'checking';
  const acctId = summary?.accountNumber || transactions[0]?.cardNumber || '4775';
  const balance = isChecking
    ? (summary?.closingBalance ?? 0).toFixed(2)
    : summary?.periodDebt !== undefined
    ? (-Math.abs(summary.periodDebt)).toFixed(2)
    : '0.00';

  const txnBlocks: string[] = [];

  for (const t of filtered) {
    const trnType = t.amount < 0 ? 'DEBIT' : 'CREDIT';
    const trnAmt = t.amount.toFixed(2);
    const dtPosted = formatOfxDate(t.date);
    const fitId = escapeOfx(t.importedId);
    const name = escapeOfx(t.cleanPayee.slice(0, 64));
    const memo = escapeOfx(t.notes.slice(0, 255));

    txnBlocks.push(
      [
        '          <STMTTRN>',
        `            <TRNTYPE>${trnType}</TRNTYPE>`,
        `            <DTPOSTED>${dtPosted}</DTPOSTED>`,
        `            <TRNAMT>${trnAmt}</TRNAMT>`,
        `            <FITID>${fitId}</FITID>`,
        `            <NAME>${name}</NAME>`,
        `            <MEMO>${memo}</MEMO>`,
        '          </STMTTRN>',
      ].join('\r\n')
    );
  }

  const bankIdTag = escapeOfx((summary?.bankId || 'vakifbank').toUpperCase());

  const accountMsgBlock = isChecking
    ? [
        '  <BANKMSGSRSV1>',
        '    <STMTTRNRS>',
        '      <TRNUID>1</TRNUID>',
        '      <STATUS>',
        '        <CODE>0</CODE>',
        '        <SEVERITY>INFO</SEVERITY>',
        '      </STATUS>',
        '      <STMTRS>',
        '        <CURDEF>TRY</CURDEF>',
        '        <BANKACCTFROM>',
        `          <BANKID>${bankIdTag}</BANKID>`,
        `          <ACCTID>${acctId}</ACCTID>`,
        '          <ACCTTYPE>CHECKING</ACCTTYPE>',
        '        </BANKACCTFROM>',
        '        <BANKTRANLIST>',
        `          <DTSTART>${dtStart}</DTSTART>`,
        `          <DTEND>${dtEnd}</DTEND>`,
        ...txnBlocks,
        '        </BANKTRANLIST>',
        '        <LEDGERBAL>',
        `          <BALAMT>${balance}</BALAMT>`,
        `          <DTASOF>${dtEnd}</DTASOF>`,
        '        </LEDGERBAL>',
        '      </STMTRS>',
        '    </STMTTRNRS>',
        '  </BANKMSGSRSV1>',
      ]
    : [
        '  <CREDITCARDMSGSRSV1>',
        '    <CCSTMTTRNRS>',
        '      <TRNUID>1</TRNUID>',
        '      <STATUS>',
        '        <CODE>0</CODE>',
        '        <SEVERITY>INFO</SEVERITY>',
        '      </STATUS>',
        '      <CCSTMTRS>',
        '        <CURDEF>TRY</CURDEF>',
        '        <CCACCTFROM>',
        `          <ACCTID>${acctId}</ACCTID>`,
        '        </CCACCTFROM>',
        '        <BANKTRANLIST>',
        `          <DTSTART>${dtStart}</DTSTART>`,
        `          <DTEND>${dtEnd}</DTEND>`,
        ...txnBlocks,
        '        </BANKTRANLIST>',
        '        <LEDGERBAL>',
        `          <BALAMT>${balance}</BALAMT>`,
        `          <DTASOF>${dtEnd}</DTASOF>`,
        '        </LEDGERBAL>',
        '      </CCSTMTRS>',
        '    </CCSTMTTRNRS>',
        '  </CREDITCARDMSGSRSV1>',
      ];

  const ofxContent = [
    'OFXHEADER:100',
    'DATA:OFXSGML',
    'VERSION:102',
    'SECURITY:NONE',
    'ENCODING:UTF-8',
    'CHARSET:CSUNICODE',
    'COMPRESSION:NONE',
    'OLDFILESPEC:NONE',
    'NEWFILESPEC:NONE',
    '',
    '<OFX>',
    '  <SIGNONMSGSRSV1>',
    '    <SONRS>',
    '      <STATUS>',
    '        <CODE>0</CODE>',
    '        <SEVERITY>INFO</SEVERITY>',
    '      </STATUS>',
    `      <DTSERVER>${now}</DTSERVER>`,
    '      <LANGUAGE>TUR</LANGUAGE>',
    '    </SONRS>',
    '  </SIGNONMSGSRSV1>',
    ...accountMsgBlock,
    '</OFX>',
    '',
  ].join('\r\n');

  return ofxContent;
}

/**
 * Exports transactions to an OFX file.
 *
 * @param filePath - Output OFX file path
 * @param transactions - Normalized transactions list
 * @param summary - Statement summary
 * @param options - Exporter options
 */
export function exportToOfxFile(
  filePath: string,
  transactions: ParsedTransaction[],
  summary?: Partial<StatementSummary>,
  options: ExporterOptions = {}
): void {
  const content = generateOfx(transactions, summary, options);
  fs.writeFileSync(filePath, content, { encoding: 'utf-8' });
}
