import { Injectable } from '@nestjs/common';
import {
  BibliographicDraft,
  Degree,
  DocumentType,
  ValidationIssue,
} from '../documents/domain/scientific-document.js';

export interface BibliographicValidationResult {
  issues: ValidationIssue[];
  normalizedDoi?: string;
  syntaxStatus: 'missing' | 'valid' | 'invalid';
}

@Injectable()
export class BibliographicValidationService {
  evaluate(
    draft: BibliographicDraft,
    review?: { doiEvidence?: string },
  ): BibliographicValidationResult {
    const issues: ValidationIssue[] = [];

    if (!draft.title?.trim()) {
      issues.push(issue('MISSING_TITLE', 'title', 'Informe o título.'));
    }
    if (
      draft.authors.length === 0 ||
      draft.authors.some(
        (author) => !author.authorId || !author.nameSnapshot.trim(),
      )
    ) {
      issues.push(
        issue(
          'MISSING_AUTHOR',
          'authors',
          'Informe ao menos um autor ou responsável identificável.',
        ),
      );
    }

    this.validateTypeSpecificFields(draft, issues);
    const doiResult = this.validateDoi(draft, issues, review?.doiEvidence);

    if (!review) {
      issues.push(
        issue(
          'RESEARCHER_REVIEW_REQUIRED',
          'validationStatus',
          'A aprovação exige revisão explícita do Pesquisador.',
        ),
      );
    }

    return { issues, ...doiResult };
  }

  private validateDoi(
    draft: BibliographicDraft,
    issues: ValidationIssue[],
    doiEvidence?: string,
  ): Pick<BibliographicValidationResult, 'normalizedDoi' | 'syntaxStatus'> {
    const suppliedDoi = draft.metadata.doi;
    const article =
      draft.documentType === DocumentType.JournalArticle ||
      draft.documentType === DocumentType.ConferencePaper;

    if (!suppliedDoi) {
      if (article) {
        issues.push(
          issue('MISSING_DOI', 'metadata.doi', 'Informe o DOI do artigo.'),
        );
      }
      return { syntaxStatus: 'missing' };
    }

    const normalizedDoi = normalizeDoi(suppliedDoi);
    if (!isValidDoiSyntax(normalizedDoi)) {
      issues.push(
        issue(
          'INVALID_DOI_SYNTAX',
          'metadata.doi',
          'O DOI informado não possui sintaxe válida.',
        ),
      );
      return { syntaxStatus: 'invalid' };
    }

    if (article && !doiEvidence) {
      issues.push(
        issue(
          'DOI_EVIDENCE_REQUIRED',
          'doiValidation.registryStatus',
          'Registre a confirmação do DOI e a evidência bibliográfica antes da aprovação.',
        ),
      );
    }

    return { normalizedDoi, syntaxStatus: 'valid' };
  }

  private validateTypeSpecificFields(
    draft: BibliographicDraft,
    issues: ValidationIssue[],
  ): void {
    const { documentType, metadata, year } = draft;
    if (documentType === DocumentType.Thesis) {
      requireYear(year, issues);
      requireText(metadata.institution, 'metadata.institution', issues);
      requireText(metadata.program, 'metadata.program', issues);
      if (metadata.degree !== Degree.Doctorate) {
        issues.push(
          issue(
            'INVALID_DEGREE',
            'metadata.degree',
            'Tese exige nível doctorate.',
          ),
        );
      }
    } else if (documentType === DocumentType.Dissertation) {
      requireYear(year, issues);
      requireText(metadata.institution, 'metadata.institution', issues);
      requireText(metadata.program, 'metadata.program', issues);
      if (metadata.degree !== Degree.Masters) {
        issues.push(
          issue(
            'INVALID_DEGREE',
            'metadata.degree',
            'Dissertação exige nível masters.',
          ),
        );
      }
    } else if (documentType === DocumentType.UndergraduateThesis) {
      requireYear(year, issues);
      requireText(metadata.institution, 'metadata.institution', issues);
      requireText(metadata.course, 'metadata.course', issues);
    } else if (documentType === DocumentType.TechnicalReport) {
      requireYear(year, issues);
      requireText(metadata.organization, 'metadata.organization', issues);
      if (!metadata.reportNumber?.trim() && !metadata.version?.trim()) {
        issues.push(
          issue(
            'MISSING_REPORT_IDENTIFIER',
            'metadata.reportNumber',
            'Informe o número/código do relatório ou uma versão identificável.',
          ),
        );
      }
    } else if (documentType === DocumentType.ExperimentalProtocol) {
      if (!metadata.institution?.trim() && !metadata.laboratory?.trim()) {
        issues.push(
          issue(
            'MISSING_PROTOCOL_RESPONSIBLE',
            'metadata.institution',
            'Informe a instituição ou o laboratório responsável.',
          ),
        );
      }
      requireText(metadata.version, 'metadata.version', issues);
      if (!metadata.protocolDate) {
        issues.push(
          issue(
            'MISSING_PROTOCOL_DATE',
            'metadata.protocolDate',
            'Informe a data do protocolo.',
          ),
        );
      }
    }
  }
}

export function normalizeDoi(value: string): string {
  return value
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .trim()
    .toLowerCase();
}

function isValidDoiSyntax(value: string): boolean {
  return /^10\.\d{4,9}\/\S+$/i.test(value);
}

function issue(code: string, field: string, message: string): ValidationIssue {
  return { code, field, message };
}

function requireText(
  value: string | undefined,
  field: string,
  issues: ValidationIssue[],
): void {
  if (!value?.trim()) {
    issues.push(
      issue('MISSING_REQUIRED_FIELD', field, `Informe o campo ${field}.`),
    );
  }
}

function requireYear(
  value: number | undefined,
  issues: ValidationIssue[],
): void {
  if (value === undefined) {
    issues.push(issue('MISSING_YEAR', 'year', 'Informe o ano.'));
  }
}
