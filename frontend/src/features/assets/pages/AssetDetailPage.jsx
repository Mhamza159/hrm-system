/**
 * @file AssetDetailPage.jsx
 * @description One asset on its own page (linked from notifications and the register): the shared
 * detail view with the actions the viewer's permissions allow.
 */

import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { cardCls, btn } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { useGetAssetByIdQuery } from '../assetApi.js';
import { AssetDetailView } from '../components/AssetDetailView.jsx';
import { useAssetFlows, useAssetPerms, AssetActions } from '../components/assetFlows.jsx';

export default function AssetDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const perms = useAssetPerms();
  const flows = useAssetFlows();
  const { currentData, isLoading, isFetching, isError, error, refetch } = useGetAssetByIdQuery(id);
  const asset = currentData?.data;

  if (isLoading && !currentData) return <ScreenSkeleton variant="profile" />;

  if (isError || !asset) {
    return (
      <div className="space-y-6">
        <BackButton fallback="/assets" />
        <section className={cn(cardCls, 'px-6 py-14 text-center')}>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{error?.status === 403 ? 'You cannot see this asset' : 'This asset was not found'}</p>
          <p className="mt-1 text-xs text-slate-500">It may have been archived, or it is outside what you can see.</p>
          <button type="button" className={cn(btn.quiet, 'mt-4')} onClick={() => navigate('/assets')}>
            Back to the register
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <BackButton fallback="/assets" />
      <PageHeader
        title={asset.name}
        description={`${asset.assetTag}, ${asset.serialNumber}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            <AssetActions asset={asset} open={flows.open} perms={perms} />
          </div>
        }
      />
      <section className={cn(cardCls, 'p-5 sm:p-6')}>
        <AssetDetailView asset={asset} canManage={perms.canManage} onResolveIssue={(a, issue) => flows.open('resolve', a, issue)} />
      </section>
      {flows.element}
    </div>
  );
}
