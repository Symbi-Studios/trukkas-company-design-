// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from '../router';
import {
  Avatar, Badge, Banner, Button, Card, DataTable, EmptyState, Icon, LabelValue, PageHeader, ProgressBar, SearchField, SectionCard, SkeletonRow, StatCard, Tabs, orNA } from '../ds';
import { useGetCompanyDocumentLibraryQuery, useGetDocumentCompanyQuery, useGetDocumentVehiclesQuery, useGetDocumentDriversQuery, useUploadCompanyComplianceDocumentMutation } from '../store/features/documents/documentsApi';
import { companyDocumentTypes, companyRequirementsFrom, documentCompliance, documentExpiryTotals, EMPTY_DOCUMENT_COMPANY, EXPIRING_SOON_DAYS } from '../store/features/documents/documentContracts';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { documentDetailHref } from '../domain/documentLinks';
import { fleetDetailHref } from '../domain/fleetLinks';
import { driverDetailHref } from '../domain/driverLinks';
import { syncTopBarSearch } from '../pageSearch';
import { VEHICLE_CLASSES } from '../domain/vehicles';
import { ComplianceChecklist, UploadDocumentModal } from '../components/DocumentCompliance';
import { DirectorVerificationFields } from '../components/DirectorVerificationPanel';
import { useToast } from '../components/Toast';
import styles from './Documents.module.css';
import { LoadError } from '../components/LoadError';
import { fraction, when } from '../domain/text';

function ComplianceCell({ summary }) {
  return (
    <ProgressBar
      value={summary.requiredMet ?? 0} max={summary.requiredTotal} caption={fraction(summary.requiredMet, summary.requiredTotal, '/') ?? 'Not available'}
      color={summary.complete ? 'var(--tk-success)' : 'var(--tk-warning)'} style={{ minWidth: 120 }}
    />
  );
}

function StatusCell({ summary }) {
  if (summary.expired) return <Badge tone="danger" dot>{summary.expired} expired</Badge>;
  if (summary.complete === null) return <Badge tone="neutral" dot>—</Badge>;
  if (!summary.complete) return <Badge tone="warning" dot>{summary.missing} missing</Badge>;
  if (summary.expiring) return <Badge tone="warning" dot>{summary.expiring} expiring</Badge>;
  return <Badge tone="success" dot>Compliant</Badge>;
}

/**
 * Compliance documents, organised by owner: the company's business onboarding
 * documents, each vehicle's papers and each driver's papers. Job and trip
 * paperwork (waybills, delivery notes) lives on the job itself.
 */
export function Documents() {
  const navigate = useNavigate();
  const { currentData: library, error: companyDocsError, isLoading: companyDocsLoading } = useGetCompanyDocumentLibraryQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: companyData, error: companyError, isLoading: companyLoading } = useGetDocumentCompanyQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: vehicleData, error: vehicleError, isLoading: vehiclesLoading } = useGetDocumentVehiclesQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: driverData, error: driverError, isLoading: driversLoading } = useGetDocumentDriversQuery(undefined, { refetchOnMountOrArgChange: true });
  const [uploadCompanyDocument] = useUploadCompanyComplianceDocumentMutation();
  const company = !companyError && companyData ? companyData : EMPTY_DOCUMENT_COMPANY;
  const [tab, setTab] = useState('company');
  const [query, setQuery] = useState('');
  const [uploadType, setUploadType] = useState(null);
  const showToast = useToast();
  useEffect(() => { if (companyError) showToast(getApiErrorMessage(companyError), 'error'); }, [companyError, showToast]);

  useEffect(() => {
    const onSearch = (event) => setQuery(event.detail || '');
    window.addEventListener('trukkas:global-search', onSearch);
    return () => window.removeEventListener('trukkas:global-search', onSearch);
  }, []);

  const companyDocs = !companyDocsError ? library?.documents : null;
  // GET /company-documents decides which company documents are required (decided 24 Nov 2026).
  const COMPANY_DOCUMENT_REQUIREMENTS = useMemo(() => companyRequirementsFrom(library), [library]);
  const companyCompliance = !companyDocsError && library?.compliance
    ? library.compliance : documentCompliance(COMPANY_DOCUMENT_REQUIREMENTS, companyDocs, Object.keys(companyDocumentTypes), library?.missingTypes ?? []);
  const vehicleRows = !vehicleError ? vehicleData ?? [] : [];
  const driverRows = !driverError ? driverData ?? [] : [];
  const { expiring, expired } = documentExpiryTotals([
    companyDocs, !vehicleError && vehicleData ? vehicleData.flatMap((row) => row.documents) : null,
    !driverError && driverData ? driverData.flatMap((row) => row.expiryDocuments) : null,
  ]);
  const compliantCount = (data) => !data || data.some((row) => row.summary.complete === null || row.summary.expired === null) ? '—' : data.filter((row) => row.summary.complete && !row.summary.expired).length;
  const q = query.toLowerCase();
  const vehiclesShown = vehicleRows.filter((r) => !q || [r.truck.plate, r.truck.makeModel].some((v) => v.toLowerCase().includes(q)));
  const driversShown = driverRows.filter((r) => !q || [r.driver.name, r.driver.licenseNumber].some((v) => v.toLowerCase().includes(q)));

  return (
    <div className={styles.page}>
      <PageHeader
        title="Documents"
        description="Compliance documents for your company, vehicles and drivers. Waybills and delivery notes stay with each job."
        actions={tab === 'company' && <Button icon="upload" onClick={() => setUploadType(COMPANY_DOCUMENT_REQUIREMENTS[0].type)}>Upload Document</Button>}
      />

      <section className={styles.stats}>
        <StatCard loading={companyDocsLoading} icon="building-2" tint={companyCompliance.summary.complete ? 'green' : 'amber'} label="Business Verification" value={fraction(companyCompliance.summary.requiredMet, companyCompliance.summary.requiredTotal, '/')} caption={companyCompliance.summary.complete ? 'All required documents in place' : 'Required documents in place'} />
        <StatCard loading={vehiclesLoading} icon="truck" label="Compliant Vehicles" value={fraction(compliantCount(!vehicleError ? vehicleData : null), !vehicleError ? vehicleData?.length : null, '/')} caption="All required papers valid" />
        <StatCard loading={driversLoading} icon="users-round" tint="purple" label="Compliant Drivers" value={fraction(compliantCount(!driverError && driverData ? driverRows : null), !driverError ? driverData?.length : null, '/')} caption="All required papers valid" />
        <StatCard loading={companyDocsLoading || vehiclesLoading || driversLoading} icon="clock-alert" tint="amber" label="Expiring Soon" value={expiring} caption={`Within ${EXPIRING_SOON_DAYS} days`} />
        <StatCard loading={companyDocsLoading || vehiclesLoading || driversLoading} icon="circle-x" tint="red" label="Expired" value={expired} caption="Renew to stay dispatchable" />
      </section>

      {!companyDocsError && library?.verificationIncomplete === true && (
        <Banner tone="warning" title="Business verification incomplete" action={<Button size="sm" variant="outline" onClick={() => setTab('company')}>Review</Button>}>
          Upload the missing company documents to keep bidding on jobs and receiving payouts.
        </Banner>
      )}

      <Card pad="none">
        <div className={styles.tabBar}>
          <Tabs value={tab} onChange={(v) => { setTab(v); setQuery(''); syncTopBarSearch(''); }} items={[
            { value: 'company', label: 'Company', count: companyDocs?.length ?? '—' },
            { value: 'vehicles', label: 'Vehicles', count: !vehicleError ? vehicleData?.length ?? '—' : '—' },
            { value: 'drivers', label: 'Drivers', count: !driverError ? driverData?.length ?? '—' : '—' },
          ]} />
        </div>

        {tab === 'company' && (
          <div className={styles.companyGrid}>
            {companyDocsLoading ? <SkeletonRow variant="list" rows={5} /> : companyDocsError ? <LoadError icon="file-text" what="company documents" error={companyDocsError} /> : <ComplianceChecklist
              title="Business Onboarding Documents"
              description="Required by Trukkas to verify your company before you can bid on jobs and receive payouts."
              requirements={COMPANY_DOCUMENT_REQUIREMENTS} docs={companyDocs ?? []}
              compliance={companyCompliance}
              unavailableTypes={companyCompliance.unavailableTypes}
              onUpload={(req) => setUploadType(req.type)} onOpen={(doc) => navigate(documentDetailHref(doc))}
              style={{ boxShadow: 'none' }}
            />}
            <div className={styles.side}>
              <SectionCard title="Company">
                <LabelValue loading={companyLoading} label="Name" value={company?.name} />
                <LabelValue loading={companyLoading} label="RC Number" value={company?.rcNumber} />
                <LabelValue loading={companyLoading} label="Verification" value={company?.verification && company.verification !== '—' ? <Badge tone={company.verification === 'Verified' ? 'success' : 'warning'}>{company.verification}</Badge> : null} />
              </SectionCard>
              {company && (
                <SectionCard title="Director" description="Director identity details reviewed by Trukkas.">
                  {company.director?.name && company.director.name !== '—' ? (
                    <div className={styles.person}>
                      <Avatar name={company.director.name} size={40} />
                      <span><strong>{company.director.name}</strong>{company.director.role && company.director.role !== '—' && <small>{company.director.role}</small>}</span>
                    </div>
                  ) : <LabelValue label="Director" value={null} />}
                  <LabelValue label="Date of Birth" value={company.director?.dob} />
                  <DirectorVerificationFields showDirector={false} />
                </SectionCard>
              )}
              <Card tone="cool" className={styles.note}>
                <Icon name="lock" size={16} color="var(--tk-blue)" />
                <span className="tk-meta">Director NIN and BVN are encrypted for manual review. Only masked values are shown here.</span>
              </Card>
            </div>
          </div>
        )}

        {tab !== 'company' && (
          <div className={styles.toolbar}>
            <SearchField placeholder={tab === 'vehicles' ? 'Search vehicles by plate or model...' : 'Search drivers by name or licence...'} value={query} onChange={(e) => { setQuery(e.target.value); syncTopBarSearch(e.target.value); }} />
            {tab === 'vehicles' && <Button variant="outline" icon="plus" onClick={() => navigate('/fleet/new')}>Add Vehicle</Button>}
          </div>
        )}

        {tab === 'vehicles' && (vehiclesLoading ? <SkeletonRow columns={6} /> : vehicleError ? <LoadError icon="truck" what="vehicles" error={vehicleError} /> : vehiclesShown.length === 0 ? <EmptyState icon="truck" title="No vehicles found" /> : (
          <DataTable
            rows={vehiclesShown} rowKey={(r) => r.truck.id} onRowClick={(r) => navigate(fleetDetailHref(r.truck.id, 'documents'))}
            columns={[
              {
                key: 'vehicle', header: 'Vehicle', render: ({ truck }) => (
                  <span className={styles.owner}>
                    <span className={styles.ownerIcon}><Icon name={VEHICLE_CLASSES.find((c) => c.value === truck.vehicleClass)?.icon || 'truck'} size={16} /></span>
                    <span><strong>{truck.plate}</strong><small>{truck.makeModel}</small></span>
                  </span>
                ),
              },
              { key: 'required', header: 'Required Documents', render: (r) => <ComplianceCell summary={r.summary} /> },
              { key: 'expiring', header: 'Expiring', render: (r) => r.summary.expiring ?? '—' },
              { key: 'expired', header: 'Expired', render: (r) => r.summary.expired ?? '—' },
              { key: 'status', header: 'Status', render: (r) => <StatusCell summary={r.summary} /> },
              { key: 'go', header: '', width: 48, render: () => <Icon name="chevron-right" size={16} color="var(--tk-ink-300)" /> },
            ]}
          />
        ))}

        {tab === 'drivers' && (driversLoading ? <SkeletonRow columns={6} /> : driverError ? <LoadError icon="user" what="drivers" error={driverError} /> : driversShown.length === 0 ? <EmptyState icon="user" title="No drivers found" /> : (
          <DataTable
            rows={driversShown} rowKey={(r) => r.driver.id} onRowClick={(r) => navigate(driverDetailHref(r.driver.id))}
            columns={[
              {
                key: 'driver', header: 'Driver', render: ({ driver }) => (
                  <span className={styles.owner}>
                    <Avatar name={driver.name} src={driver.photo || undefined} size={32} />
                    <span><strong>{driver.name}</strong><small>{driver.licenseNumber}</small></span>
                  </span>
                ),
              },
              { key: 'required', header: 'Required Documents', render: (r) => <ComplianceCell summary={r.summary} /> },
              { key: 'licence', header: 'Licence Expiry', render: ({ driver }) => driver.licenseExpiry },
              { key: 'expired', header: 'Expired', render: (r) => r.summary.expired ?? '—' },
              { key: 'status', header: 'Status', render: (r) => <StatusCell summary={r.summary} /> },
              { key: 'go', header: '', width: 48, render: () => <Icon name="chevron-right" size={16} color="var(--tk-ink-300)" /> },
            ]}
          />
        ))}
      </Card>

      <Card className={styles.note}>
        <Icon name="briefcase" size={16} color="var(--tk-blue)" />
        <span className="tk-meta">Looking for a waybill, bill of lading or delivery note? Job and trip documents are on each job’s Documents tab in <button type="button" className={styles.link} onClick={() => navigate('/my-jobs')}>My Jobs</button>.</span>
      </Card>

      <UploadDocumentModal
        open={!!uploadType} onClose={() => setUploadType(null)} ownerType="company" ownerId={company?.id} ownerLabel={company?.name}
        requirements={COMPANY_DOCUMENT_REQUIREMENTS} initialType={uploadType}
        submitDocument={async (draft) => {
          try { return await uploadCompanyDocument(draft).unwrap(); }
          catch (error) { throw new Error(getApiErrorMessage(error)); }
        }}
        onDone={(doc) => { setUploadType(null); showToast(`${doc.name} submitted for review.`); }}
      />
    </div>
  );
}
