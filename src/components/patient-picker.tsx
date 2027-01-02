'use client';

import { Button, Input } from '@still-void/ui/react';
import { useEffect, useId, useState } from 'react';
import type { PatientDto } from '@/lib/dto';
import { useApiQuery } from '@/lib/use-api-query';
import { QuickPatientForm } from './quick-patient-form';

const SEARCH_DEBOUNCE_MS = 250;
const MIN_SEARCH_LENGTH = 2;
/** Resultados por busca — a lista é para escolher, não para navegar. */
export const PATIENT_PICKER_LIMIT = 20;

interface PatientPickerProps {
  /** Id do paciente selecionado ('' = nenhum). */
  value: string;
  /** `patient` vem junto quando a escolha acabou de ser feita na busca. */
  onChange: (patientId: string, patient?: PatientDto) => void;
  label?: string;
  /** Inclui pacientes inativos nos resultados (ex.: filtro da auditoria). */
  includeInactive?: boolean;
  /**
   * Nome do paciente de `value` quando a tela já o leu no servidor (ADR-069):
   * o seletor abre com ele, sem ler a ficha por `/api`.
   */
  selectedName?: string | null;
  /**
   * Oferece "Cadastrar paciente" sem sair da tela (nova consulta, #972): o
   * paciente criado já fica selecionado.
   */
  allowQuickCreate?: boolean;
  /** Envia o termo no corpo (POST), para o nome não entrar na URL nem no log de acesso. */
  termInBody?: boolean;
}

/** Caminho e corpo da busca; sem termo suficiente, nenhuma leitura. */
function searchRequest(
  term: string,
  termInBody: boolean,
): [path: string | null, body?: string] {
  if (term.length < MIN_SEARCH_LENGTH) return [null];
  return termInBody
    ? [
        '/api/patients/search',
        JSON.stringify({ search: term, limit: PATIENT_PICKER_LIMIT }),
      ]
    : [
        `/api/patients?search=${encodeURIComponent(term)}&limit=${PATIENT_PICKER_LIMIT}`,
      ];
}

function useDebounced(value: string): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [value]);
  return debounced;
}

/**
 * Nome do selecionado: o da escolha na busca, ou — quando a tela já abre com
 * um paciente (lista de espera, recall) — lido da ficha.
 */
function SelectedPatient({
  patientId,
  knownName,
  onClear,
}: {
  patientId: string;
  knownName: string | null;
  onClear: () => void;
}) {
  const { data } = useApiQuery<PatientDto>(
    knownName ? null : `/api/patients/${encodeURIComponent(patientId)}`,
  );
  return (
    <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
      <span data-patient-picker-selected className="min-w-0 truncate">
        {knownName ?? data?.fullName ?? 'Paciente selecionado'}
      </span>
      <Button
        type="button"
        size="sm"
        variant="link"
        className="shrink-0"
        onClick={onClear}
      >
        Trocar
      </Button>
    </div>
  );
}

function SearchResults({
  term,
  includeInactive,
  termInBody,
  onPick,
}: {
  term: string;
  includeInactive: boolean;
  termInBody: boolean;
  onPick: (patient: PatientDto) => void;
}) {
  const [url, body] = searchRequest(term, termInBody);
  const { data, error, isLoading } = useApiQuery<PatientDto[]>(url, body);
  if (url === null) {
    return (
      <p className="mt-1 text-ink-3 text-xs">
        Digite ao menos {MIN_SEARCH_LENGTH} letras do nome, e-mail ou telefone.
      </p>
    );
  }
  if (error) return <p className="mt-1 text-danger text-xs">{error}</p>;
  if (isLoading || !data) {
    return <p className="mt-1 text-ink-3 text-xs">Buscando…</p>;
  }
  const results = includeInactive ? data : data.filter((p) => p.active);
  if (results.length === 0) {
    return (
      <p className="mt-1 text-ink-3 text-xs">Nenhum paciente encontrado.</p>
    );
  }
  return (
    <ul
      aria-label="Pacientes encontrados"
      className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-border"
    >
      {results.map((patient) => (
        <li key={patient.id}>
          <Button
            type="button"
            variant="ghost"
            className="wrap-anywhere h-auto w-full justify-start whitespace-normal py-2 text-left"
            onClick={() => onPick(patient)}
          >
            {patient.fullName}
            {!patient.active && ' (inativo)'}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Seleção de paciente por busca assíncrona (#197). As telas antes chamavam
 * `/api/patients` sem cursor e usavam a 1ª página (100 em ordem alfabética)
 * como lista completa: a partir do 101º paciente não dava para agendar nem
 * faturar. A busca usa o índice trigram de nome/e-mail/telefone.
 */
export function PatientPicker({
  value,
  onChange,
  label = 'Paciente',
  includeInactive = false,
  selectedName = null,
  allowQuickCreate = false,
  termInBody = false,
}: PatientPickerProps) {
  const inputId = useId();
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<PatientDto | null>(null);
  const [creating, setCreating] = useState(false);
  const debounced = useDebounced(term.trim());
  const pick = (patient: PatientDto) => {
    setTerm('');
    setCreating(false);
    setPicked(patient);
    onChange(patient.id, patient);
  };

  if (value) {
    return (
      <div className="font-medium text-sm">
        {label}
        <SelectedPatient
          patientId={value}
          knownName={picked?.id === value ? picked.fullName : selectedName}
          onClear={() => onChange('')}
        />
      </div>
    );
  }

  if (creating) {
    return (
      <div className="font-medium text-sm">
        {label}
        <QuickPatientForm
          initialName={term.trim()}
          onCreated={pick}
          onCancel={() => setCreating(false)}
        />
      </div>
    );
  }

  return (
    <div className="font-medium text-sm">
      <label htmlFor={inputId}>{label}</label>
      <Input
        id={inputId}
        type="search"
        autoComplete="off"
        placeholder="Buscar por nome, e-mail ou telefone"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        className="mt-1"
      />
      <SearchResults
        term={debounced}
        includeInactive={includeInactive}
        termInBody={termInBody}
        onPick={pick}
      />
      {allowQuickCreate ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="mt-1 px-0"
          onClick={() => setCreating(true)}
        >
          Não encontrou? Cadastrar paciente
        </Button>
      ) : null}
    </div>
  );
}
