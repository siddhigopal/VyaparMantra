import type { ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyTitle,
  emptyDescription,
  emptyAction,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="space-y-2.5 py-4" aria-busy="true">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-11 w-full animate-pulse rounded-xl bg-[#F3EDFF]" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] px-4 py-10 text-center">
        <p className="text-[14.5px] font-bold text-[#171638]">{emptyTitle}</p>
        <p className="mt-1 max-w-md text-[13px] text-[#5D577E]">{emptyDescription}</p>
        {emptyAction && <div className="mt-4">{emptyAction}</div>}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[#EFE7FF]">
      <table className="min-w-full divide-y divide-[#EFE7FF] text-left">
        <thead className="bg-[#FAF8FF]">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-3 text-[12px] font-semibold text-[#5B557E] whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F3EDFF] bg-white">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="transition-colors hover:bg-[#FAF8FF]">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3 text-[13px] text-[#171638] whitespace-nowrap ${
                    col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                  }`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
