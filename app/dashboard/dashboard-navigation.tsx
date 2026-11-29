'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bot,
  Boxes,
  Briefcase,
  Cable,
  ChartNoAxesCombined,
  ChevronDown,
  Clock3,
  DollarSign,
  Gauge,
  Layers3,
  LayoutDashboard,
  ListChecks,
  Menu,
  Plus,
  RadioTower,
  Rocket,
  Search,
  Server,
  Settings,
  Store,
  Target,
  X,
} from 'lucide-react';

type NavItem = { href: string; en: string; zh: string; icon: typeof LayoutDashboard; exact?: boolean };
type NavGroup = {
  en: string;
  zh: string;
  icon: typeof LayoutDashboard;
  href?: string;
  mobileHref?: string;
  children?: NavItem[];
};

const groups: NavGroup[] = [
  { en: 'Overview', zh: '总览', icon: LayoutDashboard, href: '/dashboard' },
  {
    en: 'Products',
    zh: '产品',
    icon: Boxes,
    mobileHref: '/dashboard/products',
    children: [
      { href: '/dashboard/products/new', en: 'Add product', zh: '添加产品', icon: Plus, exact: true },
      { href: '/dashboard/products', en: 'All products', zh: '全部产品', icon: Boxes, exact: true },
      { href: '/dashboard/products/goals', en: 'Goals', zh: '目标', icon: Target, exact: true },
    ],
  },
  {
    en: 'Data',
    zh: '数据',
    icon: ChartNoAxesCombined,
    mobileHref: '/dashboard/views/indie_hacker',
    children: [
      { href: '/dashboard/views/indie_hacker', en: 'Data dashboard', zh: '数据大盘', icon: Layers3 },
      { href: '/dashboard/data', en: 'By product', zh: '按产品查看', icon: Gauge },
      { href: '/dashboard/charts', en: 'Charts', zh: '图表', icon: BarChart3 },
      { href: '/dashboard/sources', en: 'Data sources', zh: '数据源', icon: Cable },
    ],
  },
  {
    en: 'AI reports',
    zh: 'AI 报告',
    icon: Bot,
    mobileHref: '/dashboard/agent',
    children: [
      { href: '/dashboard/agent', en: 'Create report', zh: '生成报告', icon: Bot },
      { href: '/dashboard/tasks', en: 'Report runs', zh: '运行记录', icon: Clock3 },
      { href: '/dashboard/actions', en: 'Open tasks', zh: '待办任务', icon: ListChecks },
      { href: '/dashboard/agent/radar', en: 'Notable changes', zh: '明显变化', icon: RadioTower },
      { href: '/dashboard/missions', en: 'Follow-ups', zh: '结果跟进', icon: Rocket },
      { href: '/dashboard/marketplace', en: 'AI extensions', zh: 'AI 扩展', icon: Store },
    ],
  },
  { en: 'Reports', zh: '报告', icon: BarChart3, href: '/dashboard/reports' },
  { en: 'Settings', zh: '设置', icon: Settings, href: '/dashboard/settings' },
];

const presetViews = [
  { href: '/dashboard/views/indie_hacker', en: 'Indie Hacker', zh: '独立开发者', icon: Layers3 },
  { href: '/dashboard/views/saas_revenue', en: 'SaaS Revenue', zh: 'SaaS 收入', icon: DollarSign },
  { href: '/dashboard/views/seo_growth', en: 'SEO Growth', zh: 'SEO 增长', icon: Search },
  {
    href: '/dashboard/views/cloudflare_operations',
    en: 'Infrastructure Ops',
    zh: '基础设施运维',
    icon: Server,
  },
  { href: '/dashboard/views/agency_client', en: 'Agency Client', zh: 'Agency 客户', icon: Briefcase },
] as const;

function matches(pathname: string, href: string, exact = false) {
  return exact || href === '/dashboard'
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavigationPending({ zh }: { zh: boolean }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <>
      <i className="dashboard-nav-pending-dot" aria-hidden="true" />
      <span className="dashboard-navigation-progress" role="status">
        <i />
        <span className="sr-only">{zh ? '正在加载页面' : 'Loading page'}</span>
      </span>
    </>
  );
}

function NavigationLink({
  href,
  className,
  current,
  title,
  zh,
  onNavigate,
  children,
}: {
  href: string;
  className?: string;
  current: boolean;
  title?: string;
  zh: boolean;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      className={className}
      aria-current={current ? 'page' : undefined}
      title={title}
      href={href}
      onClick={onNavigate}
    >
      {children}
      <NavigationPending zh={zh} />
    </Link>
  );
}

export function DashboardNavigation({ locale }: { locale: 'en' | 'zh' }) {
  const pathname = usePathname();
  const zh = locale === 'zh';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileGroup, setMobileGroup] = useState<string | null>(null);
  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
    setMobileGroup(null);
  };

  const visibleGroups = mobileGroup
    ? groups.filter((group) => group.en === mobileGroup && group.children?.length)
    : groups.filter((group) => group.children?.length);

  return (
    <>
      <nav className="dashboard-nav" aria-label={zh ? '后台导航' : 'Dashboard navigation'}>
        {groups.map((group) => {
          const active = group.href
            ? matches(pathname, group.href)
            : group.children?.some((item) => matches(pathname, item.href, item.exact)) || false;
          const Icon = group.icon;
          if (group.href) {
            return (
              <NavigationLink
                className="dashboard-nav-primary"
                current={active}
                href={group.href}
                key={group.href}
                zh={zh}
                onNavigate={closeMobileMenu}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{zh ? group.zh : group.en}</span>
              </NavigationLink>
            );
          }
          return (
            <details
              className="dashboard-nav-group"
              open={active || group.en === 'Products' || group.en === 'Data'}
              key={group.en}
            >
              <summary
                aria-current={active ? 'true' : undefined}
                aria-expanded={
                  mobileMenuOpen && (!mobileGroup || mobileGroup === group.en) ? true : undefined
                }
                onClick={(event) => {
                  if (window.matchMedia('(max-width: 620px)').matches) {
                    event.preventDefault();
                    if (mobileMenuOpen && mobileGroup === group.en) {
                      closeMobileMenu();
                    } else {
                      setMobileGroup(group.en);
                      setMobileMenuOpen(true);
                    }
                  }
                }}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{zh ? group.zh : group.en}</span>
                <ChevronDown className="nav-chevron" size={15} aria-hidden="true" />
              </summary>
              <div>
                {group.children?.map((item) => {
                  const ItemIcon = item.icon;
                  const itemActive = matches(pathname, item.href, item.exact);
                  return (
                    <NavigationLink current={itemActive} href={item.href} key={item.href} zh={zh}>
                      <ItemIcon size={16} aria-hidden="true" />
                      <span>{zh ? item.zh : item.en}</span>
                    </NavigationLink>
                  );
                })}
              </div>
            </details>
          );
        })}
      </nav>

      <div className="mobile-nav-bar">
        <button
          type="button"
          className="mobile-nav-toggle"
          aria-expanded={mobileMenuOpen}
          aria-controls="dashboard-mobile-nav-drawer"
          onClick={() => {
            if (mobileMenuOpen) closeMobileMenu();
            else {
              setMobileGroup(null);
              setMobileMenuOpen(true);
            }
          }}
        >
          {mobileMenuOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
          <span>
            {mobileMenuOpen ? (zh ? '收起菜单' : 'Close menu') : zh ? '展开全部分组菜单' : 'All sections'}
          </span>
        </button>
      </div>

      <div
        id="dashboard-mobile-nav-drawer"
        className="mobile-nav-drawer"
        data-open={mobileMenuOpen ? 'true' : 'false'}
        hidden={!mobileMenuOpen}
      >
        {visibleGroups.map((group) => (
          <div className="mobile-nav-drawer-group" key={group.en}>
            <strong>{zh ? group.zh : group.en}</strong>
            <div className="mobile-nav-drawer-links">
              {group.children?.map((item) => {
                const ItemIcon = item.icon;
                const itemActive = matches(pathname, item.href, item.exact);
                return (
                  <NavigationLink
                    current={itemActive}
                    href={item.href}
                    key={item.href}
                    zh={zh}
                    onNavigate={closeMobileMenu}
                  >
                    <ItemIcon size={15} aria-hidden="true" />
                    <span>{zh ? item.zh : item.en}</span>
                  </NavigationLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="view-navigation" aria-label={zh ? '预设视图' : 'Preset views'}>
        <small>{zh ? '预设视图' : 'PRESET VIEWS'}</small>
        {presetViews.map((view) => {
          const active = matches(pathname, view.href);
          const ViewIcon = view.icon;
          const label = zh ? view.zh : view.en;
          return (
            <NavigationLink
              current={active}
              href={view.href}
              key={view.href}
              title={label}
              zh={zh}
              onNavigate={closeMobileMenu}
            >
              <ViewIcon size={16} aria-hidden="true" />
              <span>{label}</span>
            </NavigationLink>
          );
        })}
      </div>
    </>
  );
}
