/**
 * @file AttritionDepartmentsPage.jsx
 * @description Attrition risk per department: how many people sit at each level, the average score and
 * its change, which signals drive each department, and a 12-week trend for one department.
 */

import React, { useMemo, useState } from 'react';
import { Building2, Flame, TrendingUp, RefreshCw } from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useGetDepartmentRiskAnalyticsQuery, useGetAttritionTrendsQuery } from '../attritionApi.js';
import { AttritionHeader, AttritionTabs, RISK_LEVELS, useRiskColor, ChangeDelta } from '../components/attritionParts.jsx';
import { ChartTip, PageSkeleton, RiskLegend, DepartmentHeatTable, deptName } from '../components/departmentParts.jsx';
import { KpiTile, KpiGrid, ChartCard, ChartEmpty, Explainer, useChartTheme } from '../../projects/components/reportKit.jsx';
import { btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const LEVEL_KEY = { Low: 'lowRisk', Medium: 'mediumRisk', High: 'highRisk', Leaving: 'leaving' };
const fmtWeek = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

export const AttritionDepartmentsPage = () => {
  const { data, isLoading, isError, isFetching, refetch } = useGetDepartmentRiskAnalyticsQuery();
  const t = useChartTheme();
  const color = useRiskColor();
  const rows = useMemo(() => (data || []).map((d) => ({ ...d, name: deptName(d) })), [data]);
  const withId = rows.filter((d) => d.departmentId);
  const [pick, setPick] = useState('');
  const deptId = pick || withId[0]?.departmentId || '';
  const trend = useGetAttritionTrendsQuery({ departmentId: deptId, weeks: 12 }, { skip: !deptId });

  const surface = t.dark ? '#111D17' : '#ffffff';
  const barHeight = Math.max(160, rows.length * 34 + 40);
  const top = rows[0];
  const rising = rows.filter((d) => d.change > 0).length;

  const header = (
    <AttritionHeader
      title="Departments"
      subtitle="Where attrition risk concentrates, and which signals drive it in each department."
      actions={
        <button type="button" onClick={refetch} disabled={isFetching} className={btn.quiet}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      }
    />
  );

  return (
    <div className="space-y-6">
      {header}
      <AttritionTabs />

      {isLoading ? (
        <PageSkeleton tiles={3} />
      ) : isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          Department risk could not be loaded.
          <button type="button" onClick={refetch} className={btn.quiet}>Retry</button>
        </div>
      ) : !rows.length ? (
        <ChartCard title="No departments yet" bodyClass="px-5 pb-5">
          <ChartEmpty>No risk scores yet. Run a recalculation from the Overview page to score everyone.</ChartEmpty>
        </ChartCard>
      ) : (
        <>
          <KpiGrid cols="sm:grid-cols-3">
            <KpiTile icon={Building2} label="Departments tracked" value={rows.length} hint="Departments with at least one scored employee you can see." />
            <KpiTile
              icon={Flame}
              tone="amber"
              label="Highest-risk department"
              value={top.name}
              hint={`Average score ${top.averageRiskScore} across ${top.totalEmployees} ${top.totalEmployees === 1 ? 'person' : 'people'} (people already leaving are left out of the average).`}
            />
            <KpiTile icon={TrendingUp} tone="rose" label="Departments with rising risk" value={rising} hint="Average score went up since the previous calculation." />
          </KpiGrid>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title="People by risk level" subtitle="Headcount at each level, highest average risk first" footer={<RiskLegend />}>
              <div style={{ height: barHeight }}>
                <ResponsiveContainer>
                  <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={6}>
                    <CartesianGrid horizontal={false} stroke={t.grid} />
                    <XAxis type="number" allowDecimals={false} tick={t.tick} stroke={t.axis} />
                    <YAxis type="category" dataKey="name" width={110} tick={t.tick} stroke={t.axis} />
                    <Tooltip
                      cursor={{ fill: t.cursor }}
                      content={({ active, payload }) => (
                        <ChartTip
                          active={active}
                          title={payload?.[0]?.payload.name}
                          rows={RISK_LEVELS.map((l) => ({ label: l, value: payload?.[0]?.payload[LEVEL_KEY[l]] ?? 0, color: color(l) }))}
                        />
                      )}
                    />
                    {RISK_LEVELS.map((l) => (
                      <Bar key={l} dataKey={LEVEL_KEY[l]} name={l} stackId="lvl" fill={color(l)} stroke={surface} strokeWidth={2} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Average risk score" subtitle="0–100, excluding people already leaving. Hover for the change since last run.">
              <div style={{ height: barHeight }}>
                <ResponsiveContainer>
                  <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={6}>
                    <CartesianGrid horizontal={false} stroke={t.grid} />
                    <XAxis type="number" domain={[0, 100]} tick={t.tick} stroke={t.axis} />
                    <YAxis type="category" dataKey="name" width={110} tick={t.tick} stroke={t.axis} />
                    <Tooltip
                      cursor={{ fill: t.cursor }}
                      content={({ active, payload }) => {
                        const d = payload?.[0]?.payload;
                        return (
                          <ChartTip
                            active={active}
                            title={d?.name}
                            rows={d && [
                              { label: 'Average score', value: d.averageRiskScore },
                              { label: 'Change', value: <ChangeDelta change={d.change} /> }
                            ]}
                          />
                        );
                      }}
                    />
                    <Bar dataKey="averageRiskScore" name="Average score" fill={t.series[0]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          <ChartCard title="What drives risk in each department" subtitle="Average points each signal adds to the score. Open a department to see its people.">
            <DepartmentHeatTable rows={rows} />
          </ChartCard>

          <ChartCard
            title="Department trend"
            subtitle="Weekly average score over the last 12 weeks"
            actions={
              withId.length > 0 && (
                <Select aria-label="Department" value={deptId} onChange={(e) => setPick(e.target.value)} className={`${inputCls} h-9 w-48`}>
                  {withId.map((d) => (
                    <option key={d.departmentId} value={d.departmentId}>{d.name}</option>
                  ))}
                </Select>
              )
            }
          >
            {!deptId ? (
              <ChartEmpty>Only people without a department are scored, so there is no department trend to show.</ChartEmpty>
            ) : trend.isFetching && !trend.data ? (
              <div className="h-64 animate-pulse rounded-lg bg-slate-100 dark:bg-[#13221B]" />
            ) : trend.isError ? (
              <ChartEmpty>
                <span>
                  The trend could not be loaded.{' '}
                  <button type="button" onClick={trend.refetch} className="font-semibold text-[#049856] underline dark:text-[#00C471]">Retry</button>
                </span>
              </ChartEmpty>
            ) : (trend.data || []).length < 2 ? (
              <ChartEmpty>Not enough weekly history yet. A reading is saved every week, so check back soon.</ChartEmpty>
            ) : (
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={trend.data} margin={{ left: -12, right: 16, top: 8 }}>
                    <CartesianGrid vertical={false} stroke={t.grid} />
                    <XAxis dataKey="week" tickFormatter={fmtWeek} tick={t.tick} stroke={t.axis} />
                    <YAxis domain={[0, 100]} tick={t.tick} stroke={t.axis} />
                    <Tooltip
                      cursor={{ stroke: t.grid }}
                      content={({ active, payload }) => {
                        const w = payload?.[0]?.payload;
                        return (
                          <ChartTip
                            active={active}
                            title={w && `Week of ${fmtWeek(w.week)}`}
                            rows={w && [
                              { label: 'Average score', value: w.avgRisk },
                              { label: 'High', value: w.high },
                              { label: 'Leaving', value: w.leaving },
                              { label: 'Readings', value: w.count }
                            ]}
                          />
                        );
                      }}
                    />
                    <Line type="monotone" dataKey="avgRisk" name="Average score" stroke={t.series[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          <Explainer title="How department numbers are worked out">
            <p>Each employee has a 0–100 risk score built from eight weighted signals. A department&apos;s <strong>average score</strong> is the mean of its people&apos;s scores, leaving out anyone already resigning or on notice (they would read 100 and hide everyone else).</p>
            <p><strong>Change</strong> compares that average with the same people&apos;s previous scores, so it shows whether the department moved since the last calculation.</p>
            <p>The heat table shows the average points each signal adds. A signal can add at most its weight (for example 20 for attendance), so a high number means that signal is a real reason for the department&apos;s risk.</p>
            <p>&quot;Unassigned&quot; groups people with no department. They are counted here but cannot be opened as a filter or trend.</p>
          </Explainer>
        </>
      )}
    </div>
  );
};
