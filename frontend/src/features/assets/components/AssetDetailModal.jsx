/**
 * @file AssetDetailModal.jsx
 * @description An asset in a dialog: the shared detail view with the actions the viewer may take.
 * Loads the asset fresh so history, repairs and problems are current.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Package } from 'lucide-react';
import { useGetAssetByIdQuery } from '../assetApi.js';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { AssetDetailView } from './AssetDetailView.jsx';
import { AssetActions } from './assetFlows.jsx';

export default function AssetDetailModal({ assetId, onClose, open, perms, isHolder = false, showPageLink = false, holderFacts }) {
  const { currentData, isError } = useGetAssetByIdQuery(assetId, { skip: !assetId });
  // My Assets knows whether this handover already has a report; merge it so the button follows it
  const asset = currentData?.data ? { ...currentData.data, ...(holderFacts || {}) } : null;
  const act = (kind, a, extra) => {
    onClose();
    open(kind, a, extra);
  };

  return (
    <Dialog
      open={Boolean(assetId)}
      onClose={onClose}
      icon={Package}
      width="max-w-4xl"
      title={asset ? asset.name : 'Asset'}
      subtitle={asset?.assetTag}
      footer={
        asset && (
          <>
            {showPageLink && (
              <Link to={`/assets/${asset._id}`} className={`${btn.ghost} mr-auto`} onClick={onClose}>
                Open full page <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
            <AssetActions asset={asset} open={act} perms={perms} isHolder={isHolder} />
          </>
        )
      }
    >
      {isError ? (
        <p className="py-10 text-center text-sm text-slate-500">This asset could not be loaded. It may be outside what you can see.</p>
      ) : !asset ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />
          ))}
        </div>
      ) : (
        <AssetDetailView asset={asset} canManage={perms.canManage} onResolveIssue={(a, issue) => act('resolve', a, issue)} />
      )}
    </Dialog>
  );
}
export { AssetDetailModal };
