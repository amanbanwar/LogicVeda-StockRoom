import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Heart,
  Menu,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';

const PRODUCTION_API_ORIGIN = 'https://logicveda-stockroom-t3hh.onrender.com';
const LOCAL_API_ORIGIN = `${window.location.protocol}//${window.location.hostname}:4000`;
const API_ORIGIN = import.meta.env.PROD
  ? PRODUCTION_API_ORIGIN
  : import.meta.env.VITE_SOCKET_URL || LOCAL_API_ORIGIN;
const API_URL = import.meta.env.PROD
  ? `${PRODUCTION_API_ORIGIN}/api/v1`
  : import.meta.env.VITE_API_URL || `${LOCAL_API_ORIGIN}/api/v1`;
const SOCKET_URL = import.meta.env.PROD
  ? PRODUCTION_API_ORIGIN
  : import.meta.env.VITE_SOCKET_URL || API_ORIGIN;

interface Variant {
  id: string;
  colour: string;
  size: string;
}

interface Product {
  id: string;
  styleCode: string;
  name: string;
  category: string;
  mrp: number;
  season?: string;
  imageUrl: string;
  variants: Variant[];
  label: string;
  rating: string;
  reviews: number;
  collection: 'Best Sellers' | 'New Arrivals' | 'Top Rated';
}

interface Site {
  id: string;
  code: string;
  name: string;
}

interface StockData {
  style: Product;
  sites: Site[];
  variants: Variant[];
  balances: Array<{
    siteId: string;
    skuId: string;
    onHand?: number;
    held: number;
    available: number;
  }>;
}

interface User {
  id: string;
  name: string;
  role: string;
  company: string;
}

interface LoginResponse {
  token: string;
  user: User;
}

const demoProducts: Product[] = [
  {
    id: 'demo-1',
    styleCode: 'KRT-1042',
    name: 'Meera Floral Anarkali',
    category: 'Kurtas & Sets',
    mrp: 2499,
    season: 'FESTIVE EDIT',
    imageUrl:
      'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=720&q=85',
    variants: [
      { id: 'v1', colour: 'Lavender', size: 'S' },
      { id: 'v2', colour: 'Lavender', size: 'M' },
      { id: 'v3', colour: 'Rose', size: 'L' },
    ],
    label: 'BESTSELLER',
    rating: '4.9',
    reviews: 128,
    collection: 'Best Sellers',
  },
  {
    id: 'demo-2',
    styleCode: 'SET-2218',
    name: 'Saanvi Sunshine Co-ord',
    category: 'Kurtas & Sets',
    mrp: 1899,
    season: 'JUST LANDED',
    imageUrl:
      'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=720&q=85',
    variants: [
      { id: 'v4', colour: 'Marigold', size: 'S' },
      { id: 'v5', colour: 'Marigold', size: 'M' },
      { id: 'v6', colour: 'Marigold', size: 'L' },
    ],
    label: 'NEW',
    rating: '4.8',
    reviews: 96,
    collection: 'New Arrivals',
  },
  {
    id: 'demo-3',
    styleCode: 'TOP-0742',
    name: 'Gul Stripe Everyday Shirt',
    category: 'Tops',
    mrp: 1499,
    season: 'FESTIVE EDIT',
    imageUrl:
      'https://images.unsplash.com/photo-1566206091558-7f218b696731?auto=format&fit=crop&w=720&q=85',
    variants: [
      { id: 'v7', colour: 'Multicolour', size: 'S' },
      { id: 'v8', colour: 'Multicolour', size: 'M' },
      { id: 'v9', colour: 'Multicolour', size: 'L' },
    ],
    label: 'JUST IN',
    rating: '4.9',
    reviews: 150,
    collection: 'Top Rated',
  },
  {
    id: 'demo-4',
    styleCode: 'JKT-0893',
    name: 'Indigo Weekend Jacket',
    category: 'Outerwear',
    mrp: 2799,
    season: 'NEW SEASON',
    imageUrl:
      'https://images.unsplash.com/photo-1548126032-079a0fb0099d?auto=format&fit=crop&w=720&q=85',
    variants: [
      { id: 'v10', colour: 'Indigo', size: 'S' },
      { id: 'v11', colour: 'Indigo', size: 'M' },
      { id: 'v12', colour: 'Indigo', size: 'L' },
    ],
    label: 'LIMITED',
    rating: '4.7',
    reviews: 76,
    collection: 'Best Sellers',
  },
  {
    id: 'demo-5',
    styleCode: 'DRS-0561',
    name: 'Gulaab Garden Wrap Dress',
    category: 'Dresses',
    mrp: 2199,
    season: 'JUST LANDED',
    imageUrl:
      'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=720&q=85',
    variants: [
      { id: 'v13', colour: 'Rose', size: 'S' },
      { id: 'v14', colour: 'Rose', size: 'M' },
      { id: 'v15', colour: 'Rose', size: 'L' },
    ],
    label: 'NEW',
    rating: '4.9',
    reviews: 89,
    collection: 'New Arrivals',
  },
];

const categories = [
  {
    name: 'Kurtas & sets',
    note: 'New season',
    image:
      'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=460&q=80',
    tone: 'lilac',
    filter: 'Kurtas & Sets',
  },
  {
    name: 'Sunglasses',
    note: 'Sunny days',
    image:
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=460&q=80',
    tone: 'blue',
    filter: 'All',
  },
  {
    name: 'Shoes',
    note: 'Step out',
    image:
      'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=460&q=80',
    tone: 'peach',
    filter: 'All',
  },
  {
    name: 'Everyday edits',
    note: 'Little treat',
    image:
      'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=460&q=80',
    tone: 'yellow',
    filter: 'Tops',
  },
  {
    name: 'Dresses',
    note: 'Made to twirl',
    image:
      'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=460&q=80',
    tone: 'pink',
    filter: 'Dresses',
  },
];

const fallbackSites: Site[] = [
  { id: 'gdn', code: 'GDN', name: 'Palda Godown' },
  { id: 's1', code: 'S1', name: 'Vijay Nagar Store' },
  { id: 's2', code: 'S2', name: 'MG Road Store' },
  { id: 's3', code: 'S3', name: 'Sapna Sangeeta Store' },
  { id: 's4', code: 'S4', name: 'Bhawarkua Store' },
  { id: 's5', code: 'S5', name: 'Palasia Store' },
  { id: 'out', code: 'OUT', name: 'Dewas Naka Outlet' },
];

const formatPrice = (price: number) =>
  `₹${price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('sr_token') || '');
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('sr_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved) as User;
    } catch {
      localStorage.removeItem('sr_user');
      return null;
    }
  });
  const [products, setProducts] = useState(demoProducts);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeCollection, setActiveCollection] = useState<Product['collection']>('Best Sellers');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cart, setCart] = useState<Product[]>([]);
  const [selectedStock, setSelectedStock] = useState<StockData | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [toast, setToast] = useState('');
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [movementSiteId, setMovementSiteId] = useState('');
  const [movementVariantId, setMovementVariantId] = useState('');
  const [movementType, setMovementType] = useState('ADJUSTMENT');
  const [movementQty, setMovementQty] = useState('1');
  const [movementReason, setMovementReason] = useState('');
  const [movementStatus, setMovementStatus] = useState('');
  const [movementError, setMovementError] = useState('');
  const [postingMovement, setPostingMovement] = useState(false);
  const selectedStockIdRef = useRef<string | null>(null);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch =
        !query ||
        product.styleCode.toLowerCase().includes(query) ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query);
      const matchesCategory =
        activeCategory === 'All' || product.category === activeCategory;
      const matchesCollection =
        Boolean(query) ||
        activeCollection === 'Best Sellers' ||
        product.collection === activeCollection;
      return matchesSearch && matchesCategory && matchesCollection;
    });
  }, [activeCategory, activeCollection, products, search]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3200);
  }, []);

  const loadProducts = useCallback(async (authToken: string) => {
    try {
      const response = await fetch(`${API_URL}/catalog/products`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!response.ok) throw new Error('Could not load the live collection.');
      const result = (await response.json()) as {
        products: Array<{
          id: string;
          styleCode: string;
          name: string;
          category: string;
          mrp: number;
          season?: string;
          colours: string[];
          sizes: string[];
        }>;
      };
      if (result.products.length) {
        setProducts(
          result.products.map((product, index) => {
            const preview = demoProducts[index % demoProducts.length];
            return {
              ...preview,
              ...product,
              imageUrl: preview.imageUrl,
              variants: product.colours.flatMap((colour) =>
                product.sizes.map((size) => ({
                  id: `${product.id}-${colour}-${size}`,
                  colour,
                  size,
                })),
              ),
              label: 'IN STORE',
              collection: 'Best Sellers',
            };
          }),
        );
      }
    } catch {
      notify('Showing the style preview. Sign in to load live stock.');
    }
  }, [notify]);

  const refreshStock = useCallback(async (productId: string, authToken: string) => {
    const response = await fetch(
      `${API_URL}/stock?productId=${encodeURIComponent(productId)}`,
      { headers: { Authorization: `Bearer ${authToken}` } },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as StockData;
    setSelectedStock(data);
    return data;
  }, []);

  const openStock = useCallback(async (productId: string) => {
    const product = products.find((entry) => entry.id === productId) || demoProducts[0];
    setMovementStatus('');
    setMovementError('');
    if (token && !productId.startsWith('demo-')) {
      try {
        const data = await refreshStock(productId, token);
        if (data) {
          setMovementSiteId(data.sites[0]?.id ?? '');
          setMovementVariantId(data.variants[0]?.id ?? '');
          return;
        }
      } catch {
        notify('Live stock is unavailable. Showing a sample size matrix.');
      }
    }
    setSelectedStock({
      style: product,
      sites: fallbackSites,
      variants: product.variants,
      balances: product.variants.flatMap((variant, variantIndex) =>
        fallbackSites.map((site, siteIndex) => ({
          siteId: site.id,
          skuId: variant.id,
          available: Math.max(0, 3 + ((variantIndex + siteIndex * 3) % 13) - siteIndex),
          held: (variantIndex + siteIndex) % 5 === 0 ? 1 : 0,
        })),
      ),
    });
  }, [notify, products, refreshStock, token]);

  useEffect(() => {
    selectedStockIdRef.current = selectedStock?.style.id ?? null;
  }, [selectedStock]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      void loadProducts(token);
    }, 0);
    const socket = io(SOCKET_URL, { auth: { token } });
    socket.on('connect', () => setLive(true));
    socket.on('disconnect', () => setLive(false));
    socket.on('connect_error', () => setLive(false));
    socket.on('stock:updated', (payload?: { itemId?: string }) => {
      setLive(true);
      notify('Stock just updated across your stores.');
      void loadProducts(token);
      const openProductId = selectedStockIdRef.current;
      if (
        openProductId &&
        !openProductId.startsWith('demo-') &&
        (!payload?.itemId || payload.itemId === openProductId)
      ) {
        void refreshStock(openProductId, token);
      }
    });
    return () => {
      window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [loadProducts, notify, refreshStock, token]);

  const handlePostMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !selectedStock || selectedStock.style.id.startsWith('demo-')) return;
    const quantity = Number(movementQty);
    if (!movementSiteId) {
      setMovementError('Select a store/site.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity === 0) {
      setMovementError('Enter a non-zero whole number for quantity (e.g. 5 or -2).');
      return;
    }
    setPostingMovement(true);
    setMovementError('');
    setMovementStatus('');
    try {
      const response = await fetch(`${API_URL}/movements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          siteId: movementSiteId,
          itemId: selectedStock.style.id,
          variantId: movementVariantId || undefined,
          quantity,
          movementType,
          reason: movementReason.trim() || undefined,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || 'Could not post movement.');
      }
      setMovementStatus(`Posted ${quantity > 0 ? `+${quantity}` : quantity} (${movementType}).`);
      setMovementReason('');
      await refreshStock(selectedStock.style.id, token);
    } catch (error) {
      setMovementError(error instanceof Error ? error.message : 'Could not post movement.');
    } finally {
      setPostingMovement(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setLoginError('');
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = (await response.json()) as LoginResponse & { error?: string };
      if (!response.ok || !result.token) {
        throw new Error(result.error || 'Unable to sign in.');
      }
      localStorage.setItem('sr_token', result.token);
      localStorage.setItem('sr_user', JSON.stringify(result.user));
      setToken(result.token);
      setUser(result.user);
      setPassword('');
      setShowLogin(false);
      notify(`Welcome back, ${result.user.name}.`);
    } catch (error) {
      setLoginError(
        error instanceof TypeError
          ? `Cannot reach the StockRoom API at ${API_URL}. Start the backend server and try again.`
          : error instanceof Error
            ? error.message
            : 'Unable to sign in.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !token) return;
    const formData = new FormData();
    formData.append('file', file);
    setUploadStatus('Uploading your stock file…');
    try {
      const response = await fetch(`${API_URL}/imports/stock`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = (await response.json()) as {
        batchId?: string;
        status?: string;
        error?: string;
        duplicate?: boolean;
      };
      if (!response.ok) throw new Error(result.error || 'Upload failed.');
      setUploadStatus(
        result.duplicate
          ? `This file was already uploaded · ${result.status}`
          : `Import queued · ${result.batchId?.slice(0, 8)}`,
      );
      notify('Your stock import is in progress.');
    } catch (error) {
      setUploadStatus(error instanceof Error ? error.message : 'Upload failed.');
    }
  };

  const addToBag = (product: Product) => {
    setCart((items) => [...items, product]);
    notify(`${product.name} added to your bag.`);
  };

  const toggleFavorite = (productId: string) => {
    setFavorites((items) =>
      items.includes(productId)
        ? items.filter((id) => id !== productId)
        : [...items, productId],
    );
  };

  const signOut = () => {
    localStorage.removeItem('sr_token');
    localStorage.removeItem('sr_user');
    setToken('');
    setUser(null);
    setLive(false);
    setProducts(demoProducts);
    setUploadStatus('');
    notify('You have signed out.');
  };

  const selectCategory = (category: string) => {
    setActiveCategory(category);
    setMobileMenu(false);
    document.getElementById('trending')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    document.getElementById('trending')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="shop-page">
      <div className="promo-strip">
        <span><Truck size={14} /> Free shipping on orders over ₹2,500</span>
        <span><PackageCheck size={14} /> Easy 30-day returns</span>
        <span><Sparkles size={14} /> New season, new you</span>
        <a href="tel:+917315550120">Call us · +91 731 555 0120</a>
      </div>

      <header className="shop-header">
        <a className="wordmark" href="#top" aria-label="Kashvi home">
          <span className="wordmark-icon">K</span>
          <span>KASHVI<small>STYLE, YOUR WAY</small></span>
        </a>
        <nav className={`main-nav ${mobileMenu ? 'is-open' : ''}`} aria-label="Main navigation">
          <a className="active" href="#top">Home</a>
          <a href="#trending">Shop <ChevronDown size={12} /></a>
          <a href="#categories">Women <ChevronDown size={12} /></a>
          <a href="#new-arrivals">New arrivals</a>
          <a href="#footer">Our story</a>
        </nav>
        <div className="header-tools">
          <form className="header-search" onSubmit={handleSearchSubmit}>
            <Search size={17} />
            <input
              aria-label="Search styles"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find your style"
              value={search}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </form>
          <button
            className="icon-action account-action"
            onClick={() => setShowLogin(true)}
            type="button"
            aria-label={user ? `Signed in as ${user.name}` : 'Staff sign in'}
          >
            <UserRound size={20} />
          </button>
          {token && (
            <span className={`live-indicator ${live ? 'is-live' : ''}`}>
              <i /> {live ? 'Live' : 'Connecting'}
            </span>
          )}
          {token && (
            <label className="import-action" title="Import stock spreadsheet">
              <PackageCheck size={17} />
              <span>Stock import</span>
              <input accept=".xlsx" onChange={handleUpload} type="file" />
            </label>
          )}
          <button
            className="icon-action bag-action"
            onClick={() => setShowCart(true)}
            type="button"
            aria-label={`Shopping bag, ${cart.length} items`}
          >
            <ShoppingBag size={20} />
            <span className="icon-count">{cart.length}</span>
          </button>
          <button
            className="mobile-menu-button"
            onClick={() => setMobileMenu(!mobileMenu)}
            type="button"
            aria-label="Toggle menu"
          >
            {mobileMenu ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </header>

      <nav className="category-ribbon" id="categories" aria-label="Shop departments">
        {[
          ['✺', 'Women’s clothing'],
          ['◉', 'Accessories'],
          ['♧', 'Sunglasses'],
          ['⌁', 'Shoes'],
          ['◇', 'Bags'],
          ['✧', 'Jewellery'],
        ].map(([icon, label]) => (
          <button key={label} onClick={() => selectCategory(label === 'Women’s clothing' ? 'All' : label === 'Accessories' ? 'Tops' : 'All')} type="button">
            <span aria-hidden="true">{icon}</span>{label}
          </button>
        ))}
        <a href="#footer" className="help-link"><Sparkles size={15} /> Need a little help?</a>
      </nav>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> THE NEW SEASON IS HERE</span>
            <h1>Refresh your<br /><span>everyday vibe.</span></h1>
            <p>Feel-good favourites, joyful colours, and little details that make the day yours.</p>
            <div className="hero-buttons">
              <a className="button-primary" href="#trending">Shop the edit <ArrowRight size={17} /></a>
              <a className="button-quiet" href="#new-arrivals">Explore collection</a>
            </div>
            <div className="hero-footnote"><span /> Thoughtfully picked for your everyday</div>
          </div>
          <div className="hero-image">
            <img
              src="https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1500&q=90"
              alt="Model in a bright, modern spring outfit"
              fetchPriority="high"
            />
            <span className="hero-sticker">A little<br /><b>more you</b></span>
            <span className="hero-image-note">THE FEEL-GOOD EDIT · SS26</span>
          </div>
          <div className="hero-bottom">
            <span className="active-dot" /><span /><span />
            <span className="hero-index">01 <i /> 03</span>
          </div>
        </section>

        <section className="category-cards section-wrap" aria-label="Shop the edit">
          {categories.map((category) => (
            <button
              className={`category-card tone-${category.tone}`}
              key={category.name}
              onClick={() => selectCategory(category.filter)}
              type="button"
            >
              <img src={category.image} alt="" loading="lazy" />
              <span className="category-card-copy">
                <small>{category.note}</small>
                <strong>{category.name}</strong>
                <span>Shop now <ArrowRight size={13} /></span>
              </span>
            </button>
          ))}
        </section>

        <section className="trending section-wrap" id="trending">
          <div className="section-title">
            <span className="eyebrow">YOUR NEXT FAVOURITE</span>
            <h2>Trending now</h2>
            <span className="title-underline" />
          </div>
          <div className="collection-tabs" role="tablist" aria-label="Product collections">
            {(['Best Sellers', 'New Arrivals', 'Top Rated'] as const).map((collection) => (
              <button
                aria-selected={activeCollection === collection}
                className={activeCollection === collection ? 'selected' : ''}
                key={collection}
                onClick={() => setActiveCollection(collection)}
                role="tab"
                type="button"
              >
                {collection}
              </button>
            ))}
          </div>
          <div className="product-grid">
            {filteredProducts.map((product, index) => (
              <article className="product-card" key={product.id} style={{ animationDelay: `${index * 70}ms` }}>
                <button className="product-image-button" onClick={() => void openStock(product.id)} type="button" aria-label={`See details for ${product.name}`}>
                  <img src={product.imageUrl} alt={product.name} loading="lazy" />
                  <span className="product-tag">{product.label}</span>
                  <span className="quick-view">Quick view <ArrowRight size={14} /></span>
                </button>
                <button
                  aria-label={favorites.includes(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}
                  aria-pressed={favorites.includes(product.id)}
                  className={`favorite-button ${favorites.includes(product.id) ? 'is-favorite' : ''}`}
                  onClick={() => toggleFavorite(product.id)}
                  type="button"
                >
                  <Heart size={18} fill={favorites.includes(product.id) ? 'currentColor' : 'none'} />
                </button>
                <div className="product-info">
                  <div className="rating"><span>★★★★★</span> {product.rating} <small>({product.reviews})</small></div>
                  <p className="product-category">{product.category} <span>·</span> {product.styleCode}</p>
                  <h3>{product.name}</h3>
                  <div className="product-price-row">
                    <strong>{formatPrice(product.mrp)}</strong>
                    <del>{formatPrice(Math.round(product.mrp * 1.28))}</del>
                    <span>{Math.round((1 - 1 / 1.28) * 100)}% off</span>
                  </div>
                  <button className="add-button" onClick={() => addToBag(product)} type="button">
                    <ShoppingBag size={15} /> Add to bag
                  </button>
                </div>
              </article>
            ))}
          </div>
          {filteredProducts.length === 0 && (
            <div className="empty-products">
              No styles found. Try a different search or collection.
              <button onClick={() => { setSearch(''); setActiveCategory('All'); }} type="button">Clear filters</button>
            </div>
          )}
          <button className="view-all-button" onClick={() => { setActiveCategory('All'); setSearch(''); setActiveCollection('Best Sellers'); }} type="button">
            Explore all styles <ArrowRight size={16} />
          </button>
        </section>

        <section className="service-strip section-wrap" aria-label="Our promises">
          <div><span className="service-icon lavender"><Truck size={20} /></span><span><strong>Free shipping</strong><small>On orders over ₹2,500</small></span></div>
          <div><span className="service-icon pink"><PackageCheck size={20} /></span><span><strong>Easy returns</strong><small>30 days, no fuss</small></span></div>
          <div><span className="service-icon blue"><ShieldCheck size={20} /></span><span><strong>Secure checkout</strong><small>Your details stay safe</small></span></div>
          <div><span className="service-icon yellow"><Heart size={20} /></span><span><strong>Here to help</strong><small>Real people, real quick</small></span></div>
        </section>

        <section className="arrival-banner" id="new-arrivals">
          <div className="arrival-copy">
            <span className="eyebrow">A FRESH LITTLE SOMETHING</span>
            <h2>New arrivals,<br /><span>just for you.</span></h2>
            <p>Easy layers and standout pieces to make every plan feel special.</p>
            <a className="button-primary" href="#trending">Meet the new edit <ArrowRight size={16} /></a>
          </div>
          <div className="arrival-image">
            <img
              src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1100&q=85"
              alt="Friends exploring new-season fashion"
              loading="lazy"
            />
          </div>
          <span className="arrival-sparkle sparkle-one">✳</span>
          <span className="arrival-sparkle sparkle-two">✦</span>
        </section>

        <section className="brand-strip section-wrap" aria-label="Curated labels">
          <span>MADE FOR YOUR MOMENTS</span>
          <div><b>kashvi</b><i>INDYA</i><b className="brand-serif">AURELIA</b><i>rangriti</i><b className="brand-serif">SUNDAY</b><i>AND MORE</i></div>
        </section>
      </main>

      <footer className="shop-footer" id="footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <a className="wordmark footer-wordmark" href="#top"><span className="wordmark-icon">K</span><span>KASHVI<small>STYLE, YOUR WAY</small></span></a>
            <p>Pieces to feel good in. Thoughtfully chosen, always you.</p>
          </div>
          <div><strong>Explore</strong><a href="#categories">Shop all</a><a href="#trending">Bestsellers</a><a href="#new-arrivals">New arrivals</a></div>
          <div><strong>Need a hand?</strong><a href="mailto:hello@kashvi.in">Contact us</a><a href="#footer">Shipping & returns</a><a href="#footer">FAQs</a></div>
          <div className="footer-note"><strong>A little note from us</strong><p>Sign in for live stock availability across our Indore stores and godown.</p>{user && <span><Check size={14} /> Signed in as {user.name}</span>}{token && <button onClick={signOut} type="button">Sign out</button>}</div>
        </div>
        <div className="footer-bottom"><span>© 2026 Kashvi · Made with a little extra love</span><span>Indore, India</span></div>
      </footer>

      {showLogin && (
        <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowLogin(false); }} role="presentation">
          <section aria-labelledby="login-title" aria-modal="true" className="login-dialog" role="dialog">
            <button className="dialog-close" onClick={() => setShowLogin(false)} type="button" aria-label="Close sign in"><X size={20} /></button>
            {user ? (
              <>
                <span className="eyebrow">YOUR STOCKROOM</span>
                <h2 id="login-title">Welcome, {user.name}.</h2>
                <p>You're signed in to {user.company}. {live ? 'Live stock updates are on.' : 'Connecting to live updates…'}</p>
                {uploadStatus && <p className="upload-status">{uploadStatus}</p>}
                <label className="upload-button"><PackageCheck size={17} /> Import stock spreadsheet<input accept=".xlsx" onChange={handleUpload} type="file" /></label>
                <button className="signout-button" onClick={() => { signOut(); setShowLogin(false); }} type="button">Sign out</button>
              </>
            ) : (
              <form onSubmit={handleLogin}>
                <span className="eyebrow">A LITTLE BEHIND THE SCENES</span>
                <h2 id="login-title">Team sign in</h2>
                <p>Sign in to see live stock at every Kashvi store.</p>
                {loginError && <div className="login-error" role="alert">{loginError}</div>}
                <label className="login-field">Work email<input autoComplete="username" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} placeholder="you@company.com" /></label>
                <label className="login-field">Password<input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} placeholder="Your password" /></label>
                <button className="button-primary login-submit" disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} /></button>
                <small className="login-note">Access is managed by your StockRoom administrator.</small>
              </form>
            )}
          </section>
        </div>
      )}

      {selectedStock && (
        <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedStock(null); }} role="presentation">
          <section aria-labelledby="stock-title" aria-modal="true" className="stock-dialog" role="dialog">
            <div className="stock-dialog-head">
              <div><span className="eyebrow">STYLE · {selectedStock.style.styleCode}</span><h2 id="stock-title">{selectedStock.style.name}</h2><p>{selectedStock.style.category} · {formatPrice(selectedStock.style.mrp)}</p></div>
              <button className="dialog-close" onClick={() => setSelectedStock(null)} type="button" aria-label="Close stock details"><X size={20} /></button>
            </div>
            <div className="stock-dialog-body">
            <div className="stock-table-wrap">
              <table className="stock-table"><thead><tr><th>Store</th>{Array.from(new Set(selectedStock.variants.map((variant) => variant.size))).map((size) => <th key={size}>{size}</th>)}</tr></thead>
                <tbody>{selectedStock.sites.map((site) => <tr key={site.id}><td><b>{site.code}</b><span>{site.name}</span></td>{Array.from(new Set(selectedStock.variants.map((variant) => variant.size))).map((size) => {
                  const variant = selectedStock.variants.find((entry) => entry.size === size);
                  const balance = selectedStock.balances.find((entry) => entry.siteId === site.id && entry.skuId === variant?.id);
                  return <td key={size}><span className={`stock-number ${(balance?.available || 0) > 0 ? '' : 'out'}`}>{balance?.available ?? '—'}</span></td>;
                })}</tr>)}</tbody>
              </table>
            </div>
            {token && !selectedStock.style.id.startsWith('demo-') && user && ['ADMIN', 'GODOWN_INCHARGE', 'STORE_MANAGER', 'STORE_STAFF'].includes(user.role) && (
              <form className="movement-form" onSubmit={handlePostMovement}>
                <div className="movement-form-head">
                  <strong>Edit stock (Post movement)</strong>
                  <span>Saves to ledger &amp; updates all open tabs live</span>
                </div>
                <div className="movement-form-grid">
                  <label>
                    Store
                    <select
                      value={movementSiteId}
                      onChange={(event) => setMovementSiteId(event.target.value)}
                      required
                    >
                      {selectedStock.sites.map((site) => (
                        <option key={site.id} value={site.id}>
                          {site.code} · {site.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Variant
                    <select
                      value={movementVariantId}
                      onChange={(event) => setMovementVariantId(event.target.value)}
                    >
                      {selectedStock.variants.map((variant) => (
                        <option key={variant.id} value={variant.id}>
                          {variant.colour} · {variant.size}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Type
                    <select
                      value={movementType}
                      onChange={(event) => setMovementType(event.target.value)}
                    >
                      {['ADJUSTMENT', 'RECEIPT', 'SALE', 'OPENING', 'TRANSFER_IN', 'TRANSFER_OUT'].map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Qty
                    <input
                      type="number"
                      step={1}
                      value={movementQty}
                      onChange={(event) => setMovementQty(event.target.value)}
                      placeholder="e.g. 5 or -2"
                      required
                    />
                  </label>
                  <label className="movement-reason">
                    Reason
                    <input
                      type="text"
                      value={movementReason}
                      onChange={(event) => setMovementReason(event.target.value)}
                      placeholder="Optional note"
                    />
                  </label>
                  <button className="button-primary movement-submit" disabled={postingMovement} type="submit">
                    {postingMovement ? 'Saving…' : 'Save movement'}
                  </button>
                </div>
                {movementError && <p className="movement-feedback error" role="alert">{movementError}</p>}
                {movementStatus && <p className="movement-feedback success" role="status">{movementStatus}</p>}
              </form>
            )}
            {token && !selectedStock.style.id.startsWith('demo-') && user && !['ADMIN', 'GODOWN_INCHARGE', 'STORE_MANAGER', 'STORE_STAFF'].includes(user.role) && (
              <p className="stock-signin-note">Read-only access for role {user.role}.</p>
            )}
            {!token && <p className="stock-signin-note">Sample availability shown. <button onClick={() => { setSelectedStock(null); setShowLogin(true); }} type="button">Sign in to see live stock</button></p>}
            </div>
          </section>
        </div>
      )}

      {showCart && (
        <div className="overlay cart-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCart(false); }} role="presentation">
          <aside aria-labelledby="cart-title" aria-modal="true" className="cart-drawer" role="dialog">
            <div className="cart-head"><h2 id="cart-title">Your bag <span>{cart.length}</span></h2><button className="dialog-close" onClick={() => setShowCart(false)} type="button" aria-label="Close bag"><X size={20} /></button></div>
            {cart.length ? <>
              <div className="cart-items">{cart.map((product, index) => <div className="cart-item" key={`${product.id}-${index}`}><img src={product.imageUrl} alt="" /><div><strong>{product.name}</strong><span>{product.styleCode}</span><b>{formatPrice(product.mrp)}</b></div><button onClick={() => setCart((items) => items.filter((_, itemIndex) => itemIndex !== index))} type="button" aria-label={`Remove ${product.name}`}><X size={16} /></button></div>)}</div>
              <div className="cart-total"><span>Subtotal</span><strong>{formatPrice(cart.reduce((sum, product) => sum + product.mrp, 0))}</strong></div>
              <button className="button-primary checkout-button" onClick={() => notify('Checkout is coming soon.')} type="button">Continue to checkout <ArrowRight size={16} /></button>
            </> : <div className="cart-empty"><ShoppingBag size={30} /><h3>Your bag is taking a breather</h3><p>Find something that feels like you.</p><button className="button-primary" onClick={() => setShowCart(false)} type="button">Keep browsing</button></div>}
          </aside>
        </div>
      )}

      {toast && <div className="toast-message" role="status">{toast}</div>}
      {uploadStatus && token && <div className="upload-toast"><PackageCheck size={15} /> {uploadStatus}</div>}
    </div>
  );
}

export default App;
