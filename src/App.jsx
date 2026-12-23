
import { useEffect, useState } from "react";
import "./App.css";
import { supabase } from "./supabase";

const categories = [
  "All",
  "Food",
  "Stationery",
  "Essentials",
  "Electronics",
];

const initialForm = {
  name: "",
  category: "Food",
  price: "",
  quantity: "",
};

function App() {
  // USER AND HOSTEL PROFILE
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);

  const [hostelInput, setHostelInput] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const [entryError, setEntryError] = useState("");
  const [entryBusy, setEntryBusy] = useState(false);
  const [showProfileForm, setShowProfileForm] = useState(false);

  // PRODUCTS
  const [products, setProducts] = useState([]);
  const [myItems, setMyItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState("");

  // NAVIGATION
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("Home");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showSellForm, setShowSellForm] = useState(false);

  // SELL FORM
  const [form, setForm] = useState(initialForm);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");

  // CHECK EXISTING SUPABASE SESSION
  useEffect(() => {
    let mounted = true;

    async function initializeSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        setEntryError(error.message);
      }

      setUser(data?.session?.user || null);
      setAuthLoading(false);
    }

    initializeSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;

      setUser(session?.user || null);

      if (!session) {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // LOAD EXISTING HOSTEL PROFILE
  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }

    // Avoid a profile-fetch race while saving hostel details.
    if (profileSaving) return;

    let cancelled = false;

    async function loadProfile() {
      setProfileLoading(true);

      const { data, error } = await supabase
        .from("profiles")
        .select("id, hostel, room")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        setEntryError(error.message);
        setProfile(null);
      } else {
        setProfile(data);

        if (data) {
          setHostelInput(data.hostel);
          setRoomInput(data.room);
        }
      }

      setProfileLoading(false);
    }

    loadProfile();

    return () => {
      cancelled = true;
    };
  }, [user, profileSaving]);

  // ENTER HOSTELMART / SAVE PROFILE
  async function enterHostelMart(event) {
    event.preventDefault();

    setEntryError("");
    setEntryBusy(true);
    setProfileSaving(true);

    try {
      let currentUser = user;

      // Create anonymous account only on first visit.
      if (!currentUser) {
        const { data, error } =
          await supabase.auth.signInAnonymously();

        if (error) throw error;

        currentUser = data.user;

        if (!currentUser) {
          throw new Error("Unable to create your session.");
        }
      }

      // Save hostel and room against the anonymous user ID.
      const { data, error } = await supabase
        .from("profiles")
        .upsert(
          {
            id: currentUser.id,
            hostel: hostelInput.trim(),
            room: roomInput.trim(),
          },
          { onConflict: "id" }
        )
        .select("id, hostel, room")
        .single();

      if (error) throw error;

      setUser(currentUser);
      setProfile(data);
      setShowProfileForm(false);
      setEntryError("");
    } catch (error) {
      setEntryError(
        error.message || "Unable to enter HostelMart."
      );
    } finally {
      setProfileSaving(false);
      setEntryBusy(false);
    }
  }

  // FETCH PRODUCTS FOR THIS HOSTEL
  useEffect(() => {
    if (!user || !profile) {
      setProducts([]);
      setMyItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadProducts() {
      setLoading(true);
      setDbError("");

      const [marketResult, myResult] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("hostel", profile.hostel)
          .eq("status", "available")
          .order("created_at", { ascending: false }),

        supabase
          .from("products")
          .select("*")
          .eq("seller_id", user.id)
          .order("created_at", { ascending: false }),
      ]);

      if (cancelled) return;

      if (marketResult.error) {
        setDbError(marketResult.error.message);
      } else {
        setProducts(marketResult.data || []);
      }

      if (myResult.error) {
        setDbError((previous) =>
          previous
            ? previous + " | " + myResult.error.message
            : myResult.error.message
        );
      } else {
        setMyItems(myResult.data || []);
      }

      setLoading(false);
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
  }, [user, profile]);

  // SEARCH AND CATEGORY FILTER
  const filteredProducts = products.filter((product) => {
    const matchesCategory =
      activeCategory === "All" ||
      product.category === activeCategory;

    const matchesSearch = product.name
      .toLowerCase()
      .includes(search.toLowerCase());

    return matchesCategory && matchesSearch;
  });

  // UPDATE SELL FORM
  function updateForm(event) {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  }

  // PUBLISH PRODUCT TO SUPABASE
  async function addProduct(event) {
    event.preventDefault();

    if (!user || !profile) {
      setPublishError("Please enter your hostel details first.");
      return;
    }

    setPublishing(true);
    setPublishError("");

    try {
      const newProduct = {
        seller_id: user.id,
        hostel: profile.hostel,
        name: form.name.trim(),
        category: form.category,
        price: Number(form.price),
        quantity: Number(form.quantity),
        room: profile.room,
        status: "available",
      };

      const { data, error } = await supabase
        .from("products")
        .insert([newProduct])
        .select()
        .single();

      if (error) throw error;

      setProducts((previous) => [data, ...previous]);
      setMyItems((previous) => [data, ...previous]);

      setForm(initialForm);
      setShowSellForm(false);
      setSelectedProduct(null);
      setActiveTab("Home");
      setActiveCategory("All");
      setSearch("");

      alert("Your product has been published successfully!");
    } catch (error) {
      setPublishError(error.message);
    } finally {
      setPublishing(false);
    }
  }

  // NAVIGATION
  function changeTab(tab) {
    setActiveTab(tab);
    setSelectedProduct(null);
    setShowSellForm(false);
  }

  // LOADING
  if (authLoading || (user && profileLoading)) {
    return (
      <div className="app">
        <main>
          <section className="page-section">
            <h1>HostelMart</h1>
            <p>Getting everything ready...</p>
          </section>
        </main>
      </div>
    );
  }

  // HOSTEL ENTRY SCREEN
  if (!profile || showProfileForm) {
    return (
      <div className="app entry-app">
        <header className="topbar entry-topbar">
          <div className="brand">
            <span className="brand-icon">H</span>
            <span>Hostel<span className="brand-green">Mart</span></span>
          </div>
          <span className="entry-top-note">THE HOSTEL COMMUNITY MARKET</span>
        </header>

        <main className="entry-main">
          <section className="entry-layout">
            <div className="entry-visual">
              <div className="entry-orb entry-orb-one" />
              <div className="entry-orb entry-orb-two" />
              <div className="entry-kicker"><span className="entry-kicker-dot" /> CAMPUS LIFE, MADE EASIER</div>
              <h1>{showProfileForm ? <>Your space.<br /><em>Your details.</em></> : <>Good finds are<br /><em>closer than you think.</em></>}</h1>
              <p className="entry-description">
                Buy, sell and discover everyday essentials with people in your hostel. Simple, local and just a few steps away.
              </p>
              <div className="entry-benefits">
                <div className="entry-benefit"><span className="benefit-icon">↗</span><span><strong>Discover nearby</strong><small>Find useful things around your hostel</small></span></div>
                <div className="entry-benefit"><span className="benefit-icon">⌂</span><span><strong>Easy room pickup</strong><small>Coordinate directly with other residents</small></span></div>
                <div className="entry-benefit"><span className="benefit-icon">₹</span><span><strong>Keep it simple</strong><small>Connect first, settle payment offline</small></span></div>
              </div>
              <div className="entry-decoration" aria-hidden="true">
                <span className="deco-card deco-card-back">✳</span>
                <span className="deco-card deco-card-front"><b>H</b><small>HOSTEL<br />COMMUNITY</small></span>
                <span className="deco-spark">✦</span>
              </div>
            </div>

            <div className="entry-panel-wrap">
              <div className="entry-panel">
                <div className="entry-panel-icon">⌂</div>
                <p className="entry-panel-eyebrow">{showProfileForm ? "PROFILE SETTINGS" : "LET'S GET YOU IN"}</p>
                <h2>{showProfileForm ? "Update your details" : "Welcome to HostelMart"}</h2>
                <p className="entry-panel-copy">
                  {showProfileForm ? "Keep your hostel and room details up to date." : "Choose your hostel and add your room number to explore your community marketplace."}
                </p>

                <form className="entry-form" onSubmit={enterHostelMart}>
                  <div className="entry-field">
                    <label htmlFor="hostel-name">Hostel / building</label>
                    <div className="entry-input-wrap"><span>⌂</span><input id="hostel-name" type="text" value={hostelInput} onChange={(event) => setHostelInput(event.target.value)} placeholder="e.g. KP7AB" required maxLength={60} /></div>
                  </div>
                  <div className="entry-field">
                    <label htmlFor="room-number">Room number</label>
                    <div className="entry-input-wrap"><span>▦</span><input id="room-number" type="text" value={roomInput} onChange={(event) => setRoomInput(event.target.value)} placeholder="e.g. 204" required maxLength={20} /></div>
                  </div>

                  {entryError && <p className="entry-error" role="alert">{entryError}</p>}

                  <button className="entry-submit" type="submit" disabled={entryBusy}>
                    {entryBusy ? "Getting things ready..." : <>{showProfileForm ? "Save my details" : "Enter the marketplace"} <span>→</span></>}
                  </button>
                </form>
                <div className="entry-secure-note"><span>✦</span> No email. No password. Just your hostel details.</div>
              </div>
              <p className="entry-footnote">By continuing, you agree to use HostelMart respectfully with your hostel community.</p>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // MAIN APPLICATION
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">H</span>
          <span>
            Hostel<span className="brand-green">Mart</span>
          </span>
        </div>

        <button
          className="profile-button"
          title="Update hostel details"
          onClick={() => {
            setShowProfileForm(true);
            setSelectedProduct(null);
            setShowSellForm(false);
          }}
        >
          {profile.room.slice(0, 2).toUpperCase()}
        </button>
      </header>

      <main>
        {selectedProduct ? (
          <section className="page-section">
            <button
              className="back-button"
              onClick={() => setSelectedProduct(null)}
            >
              ← Back to marketplace
            </button>

            <div
              className="detail-image"
              style={{
                backgroundColor:
                  selectedProduct.color || "#eaf3eb",
              }}
            >
              {selectedProduct.emoji || "📦"}
            </div>

            <p className="product-category">
              {selectedProduct.category}
            </p>

            <h1>{selectedProduct.name}</h1>

            <h2 className="detail-price">
              ₹{selectedProduct.price}
            </h2>

            <p>Available quantity: {selectedProduct.quantity}</p>

            <p>
              Pickup location: Room {selectedProduct.room}
            </p>

            <p className="detail-note">
              Contact the seller and arrange pickup directly.
              Payment is offline.
            </p>

            <button
              className="primary-button"
              onClick={() =>
                alert(
                  "Buyer-seller contact will be added in the next stage."
                )
              }
            >
              I'm interested
            </button>
          </section>
        ) : showSellForm ? (
          <section className="sell-page">
            <button className="back-button sell-back" onClick={() => setShowSellForm(false)}>← <span>Back to marketplace</span></button>
            <div className="sell-heading">
              <div>
                <p className="sell-eyebrow">GIVE YOUR ITEMS A NEW HOME</p>
                <h1>List something <em>useful.</em></h1>
                <p className="sell-intro">Turn things you no longer need into someone else's great find.</p>
              </div>
              <div className="sell-heading-art" aria-hidden="true"><span>↗</span><b>+</b><i>✳</i></div>
            </div>

            <div className="sell-layout">
              <form className="sell-form-card" onSubmit={addProduct}>
                <div className="sell-card-title"><span className="sell-step">01</span><div><h2>Product details</h2><p>Tell your hostel mates what you're listing.</p></div></div>

                <div className="sell-field">
                  <label htmlFor="product-name">What are you selling?</label>
                  <input id="product-name" name="name" value={form.name} onChange={updateForm} placeholder="e.g. Engineering mathematics textbook" required maxLength="80" />
                </div>

                <div className="sell-field">
                  <label htmlFor="product-category">Choose a category</label>
                  <select id="product-category" name="category" value={form.category} onChange={updateForm}>
                    {categories.filter((category) => category !== "All").map((category) => <option key={category}>{category}</option>)}
                  </select>
                </div>

                <div className="sell-fields-row">
                  <div className="sell-field">
                    <label htmlFor="product-price">Your price</label>
                    <div className="sell-input-prefix"><span>₹</span><input id="product-price" name="price" type="number" min="0" max="100000" step="1" value={form.price} onChange={updateForm} placeholder="0.00" required /></div>
                  </div>
                  <div className="sell-field">
                    <label htmlFor="product-quantity">Quantity available</label>
                    <input id="product-quantity" name="quantity" type="number" min="1" max="1000" step="1" value={form.quantity} onChange={updateForm} placeholder="e.g. 1" required />
                  </div>
                </div>

                <div className="sell-pickup"><span className="sell-pickup-icon">⌂</span><div><strong>Pickup location</strong><p>Your listing will show <b>{profile.hostel} · Room {profile.room}</b></p></div><span className="sell-edit-note">Your profile</span></div>

                {publishError && <p className="sell-error" role="alert">{publishError}</p>}

                <button className="sell-submit" type="submit" disabled={publishing}>
                  {publishing ? "Publishing your listing..." : <>Publish listing <span>→</span></>}
                </button>
                <p className="sell-terms">Make sure your item details and price are accurate before publishing.</p>
              </form>

              <aside className="sell-side">
                <div className="sell-side-icon">✳</div>
                <p className="sell-side-label">A LITTLE MARKETPLACE TIP</p>
                <h3>Good listings get noticed.</h3>
                <p>Use a clear product name, choose the right category and set a fair price. It helps people find exactly what they need.</p>
                <div className="sell-tip-list"><span>✓ Clear product name</span><span>✓ Correct category</span><span>✓ Fair, honest pricing</span></div>
                <div className="sell-side-bottom"><span>HOSTELMART</span><b>Made for hostel life.</b></div>
              </aside>
            </div>
          </section>
        ) : activeTab === "My Items" ? (
          <section className="page-section">
            <h1>My listings</h1>

            <p className="form-subtitle">
              Products published using your account.
            </p>

            {loading ? (
              <p>Loading your listings...</p>
            ) : myItems.length === 0 ? (
              <div className="empty-state">
                <span>📦</span>
                <p>You haven't listed anything yet.</p>

                <button
                  className="primary-button"
                  onClick={() => setShowSellForm(true)}
                >
                  Sell your first item
                </button>
              </div>
            ) : (
              <div className="product-grid">
                {myItems.map((product) => (
                  <article
                    className="product-card"
                    key={product.id}
                    onClick={() => setSelectedProduct(product)}
                  >
                    <div
                      className="product-image"
                      style={{
                        backgroundColor:
                          product.color || "#eaf3eb",
                      }}
                    >
                      <span>{product.emoji || "📦"}</span>
                    </div>

                    <div className="product-info">
                      <h3>{product.name}</h3>

                      <div className="product-bottom">
                        <strong>₹{product.price}</strong>
                        <span>Room {product.room}</span>
                      </div>

                      <p>Status: {product.status}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            <section className="welcome">
              <p className="eyebrow">
                YOUR HOSTEL, YOUR MARKETPLACE
              </p>

              <h1>
                Everything you need,
                <br />
                just a room away.
              </h1>

              <p className="welcome-subtitle">
                Discover great finds from fellow hostel residents.
              </p>

              <p className="form-subtitle">
                📍 {profile.hostel} · Room {profile.room}
              </p>
            </section>

            <div className="search-box">
              <span>⌕</span>

              <input
                placeholder="Search for Maggi, books, essentials..."
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />
            </div>

            <section className="category-section">
              <div className="section-heading">
                <h2>Categories</h2>
              </div>

              <div className="category-list">
                {categories.map((category) => (
                  <button
                    key={category}
                    className={`category-chip ${
                      activeCategory === category ? "selected" : ""
                    }`}
                    onClick={() => setActiveCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </section>

            <section className="products-section">
              <div className="section-heading">
                <div>
                  <h2>Fresh finds</h2>
                  <p>Recently listed in {profile.hostel}</p>
                </div>

                <span className="live-label">
                  ● LIVE LISTINGS
                </span>
              </div>

              {loading && <p>Loading products...</p>}

              {dbError && (
                <p className="empty-state">
                  Database error: {dbError}
                </p>
              )}

              <div className="product-grid">
                {filteredProducts.map((product) => (
                  <article
                    className="product-card"
                    key={product.id}
                    onClick={() => setSelectedProduct(product)}
                  >
                    <div
                      className="product-image"
                      style={{
                        backgroundColor:
                          product.color || "#eaf3eb",
                      }}
                    >
                      <span>{product.emoji || "📦"}</span>

                      <span className="available-label">
                        Available
                      </span>
                    </div>

                    <div className="product-info">
                      <p className="product-category">
                        {product.category}
                      </p>

                      <h3>{product.name}</h3>

                      <div className="product-bottom">
                        <strong>₹{product.price}</strong>
                        <span>Room {product.room}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              {!loading &&
                !dbError &&
                filteredProducts.length === 0 && (
                  <p className="empty-state">
                    No matching products found.
                  </p>
                )}
            </section>
          </>
        )}
      </main>

      {!selectedProduct && (
        <nav className="bottom-nav">
          <button
            className={
              activeTab === "Home" ? "nav-item active" : "nav-item"
            }
            onClick={() => changeTab("Home")}
          >
            <span className="nav-icon">⌂</span>
            <span>Home</span>
          </button>

          <button
            className={
              activeTab === "Explore"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => {
              changeTab("Explore");

              document
                .querySelector(".search-box")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <span className="nav-icon">⌕</span>
            <span>Explore</span>
          </button>

          <button
            className="nav-item"
            onClick={() => {
              setSelectedProduct(null);
              setShowSellForm(true);
              setPublishError("");
            }}
          >
            <span className="nav-icon">＋</span>
            <span>Sell</span>
          </button>

          <button
            className={
              activeTab === "My Items"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => changeTab("My Items")}
          >
            <span className="nav-icon">▤</span>
            <span>My Items</span>
          </button>
        </nav>
      )}
    </div>
  );
}

export default App;
