export function exportMetrics() {
  const totals = { success: 0, error: 0 };
  let seconds = 0;
  return {
    start() {
      const begin = performance.now();
      return (ok) => {
        totals[ok ? 'success' : 'error']++;
        seconds += (performance.now() - begin) / 1000;
      };
    },
    send(res) {
      res.writeHead(200, {
        'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        [
          '# HELP tdtu_report_exports_total Completed Excel export operations by outcome.',
          '# TYPE tdtu_report_exports_total counter',
          ...Object.entries(totals).map(
            ([result, n]) => 'tdtu_report_exports_total{result="' + result + '"} ' + n,
          ),
          '# HELP tdtu_report_export_duration_seconds Time spent on completed Excel export operations.',
          '# TYPE tdtu_report_export_duration_seconds summary',
          'tdtu_report_export_duration_seconds_count ' + (totals.success + totals.error),
          'tdtu_report_export_duration_seconds_sum ' + seconds,
          '',
        ].join('\n'),
      );
    },
  };
}
