/**
 * @file AttritionModelPage.jsx
 * @description How the risk score is weighted (HR-tunable) and how well past scores predicted real exits.
 * Company-wide manage access only; everyone else sees an explanation instead.
 */

import React from 'react';
import { useGetAttritionModelQuery, useGetAttritionBacktestQuery } from '../attritionApi.js';
import { AttritionHeader, AttritionTabs, useAttritionAccess } from '../components/attritionParts.jsx';
import { ModelSettings, Backtest, ModelLocked } from '../components/modelParts.jsx';
import { Explainer, Section } from '../../projects/components/reportKit.jsx';
import { btn } from '../../../components/common/kit.jsx';

const pulse = 'animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]';

function LoadError({ what, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
      {what} could not be loaded.
      <button type="button" onClick={onRetry} className={btn.quiet}>Retry</button>
    </div>
  );
}

function ModelContent() {
  const model = useGetAttritionModelQuery();
  const bt = useGetAttritionBacktestQuery();
  return (
    <>
      <Section title="Model settings" subtitle="How much each signal counts, and where Medium and High start.">
        {model.isLoading ? <div className={`${pulse} h-96`} /> : model.isError ? <LoadError what="Model settings" onRetry={model.refetch} /> : <ModelSettings model={model.data} />}
      </Section>

      <Section title="Accuracy check" subtitle="Did earlier scores flag the people who later left?">
        {bt.isLoading ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${pulse} h-28`} />)}</div>
            <div className={`${pulse} h-64`} />
          </div>
        ) : bt.isError ? (
          <LoadError what="The accuracy check" onRetry={bt.refetch} />
        ) : (
          <Backtest bt={bt.data} />
        )}
      </Section>

      <Explainer title="How the accuracy check works">
        <p>We look at everyone who resigned or left in the last 12 months and take their latest risk reading from at least 14 days before they resigned, so the score could not have known about the resignation.</p>
        <p>For comparison we take everyone still working here and use their reading from about 90 days ago.</p>
        <p><strong>Caught (recall)</strong> is the share of leavers who were flagged. <strong>Precision</strong> is the share of flagged people who actually left. A model that flags everyone catches every leaver but has poor precision, so read both together.</p>
        <p>Weekly readings only start once scoring runs, so the check needs a few months of history and at least 5 leavers and 10 stayers before the numbers mean much.</p>
      </Explainer>
    </>
  );
}

export const AttritionModelPage = () => {
  const { canModel } = useAttritionAccess();
  return (
    <div className="space-y-6">
      <AttritionHeader title="Model & accuracy" subtitle="Tune how the risk score is built and check it against real exits." />
      <AttritionTabs />
      {canModel ? <ModelContent /> : <ModelLocked />}
    </div>
  );
};
