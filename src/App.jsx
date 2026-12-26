
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const categories = [
  "All",
  "Food",
  "Stationery",
  "Essentials",
  "Electronics",
];

const ADMIN_UID = "62dae658-a331-42b6-986a-d1640bbaef0e";
// These two values only trigger the admin-entry check. They are NOT credentials.
const ADMIN_HOSTEL_TRIGGER = "HOSTELMART-ADMIN";
const ADMIN_ROOM_TRIGGER = "ACCESS-PORTAL";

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
  const [adminMode, setAdminMode] = useState(false);
  const [adminProducts, setAdminProducts] = useState([]);
  const [statusBusyId, setStatusBusyId] = useState(null);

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
  const [darkMode, setDarkMode] = useState(false);

useEffect(() => {
  localStorage.setItem("hostelmart-dark-mode", darkMode);

  document.body.classList.toggle("dark-mode", darkMode);
}, [darkMode]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showSellForm, setShowSellForm] = useState(false);

 // SELL FORM
const [form, setForm] = useState(initialForm);
const [publishing, setPublishing] = useState(false);
const [publishError, setPublishError] = useState("");

// PRODUCT PHOTO
const [productImage, setProductImage] = useState(null);
const [imagePreview, setImagePreview] = useState("");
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
      const isAdminTrigger =
        hostelInput.trim().toUpperCase() === ADMIN_HOSTEL_TRIGGER &&
        roomInput.trim().toUpperCase() === ADMIN_ROOM_TRIGGER;

      // The entry combination is only a shortcut. The authenticated Supabase UID
      // is the actual authorization check; never rely on the combination alone.
      if (isAdminTrigger) {
        if (!user || user.id !== ADMIN_UID) {
          throw new Error("Admin access is not available for this account.");
        }
        setAdminMode(true);
        setShowProfileForm(false);
        setEntryError("");
        return;
      }

      setAdminMode(false);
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
  // SWITCH TO A NEW USER
  async function switchUser() {
    const confirmed = window.confirm(
      "Switch user? Your current anonymous account cannot be recovered after signing out."
    );

    if (!confirmed) return;

    setEntryBusy(true);
    setEntryError("");

    try {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      setUser(null);
      setProfile(null);
      setAdminMode(false);
      setProducts([]);
      setMyItems([]);
      setAdminProducts([]);
      setShowProfileForm(true);
      setActiveTab("Home");
      setSelectedProduct(null);

    } catch (error) {
      setEntryError(error.message || "Unable to switch user.");
    } finally {
      setEntryBusy(false);
    }
  }
  // FETCH PRODUCTS FOR THIS HOSTEL OR ADMIN DASHBOARD
  useEffect(() => {
    if (!user || (!profile && !adminMode)) {
      setProducts([]);
      setMyItems([]);
      setAdminProducts([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadProducts() {
      setLoading(true);
      setDbError("");

      if (adminMode) {
        const { data, error } = await supabase
          .from("products")
          .select("*")
          .order("created_at", { ascending: false });

        if (cancelled) return;
        if (error) {
          setDbError(error.message);
        } else {
          setAdminProducts(data || []);
        }
        setLoading(false);
        return;
      }

      const [marketResult, myResult] = await Promise.all([
        supabase
          .from("products")
          .select("*")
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
        console.log("CURRENT USER:", user.id);
console.log("MY LISTINGS:", myResult.data);
      }

      setLoading(false);
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
  }, [user, profile, adminMode]);

  // CHANGE A LISTING'S STATUS (seller-owned rows or admin-authorized rows)
  async function changeProductStatus(product, nextStatus) {
    setStatusBusyId(product.id);
    setDbError("");

    try {
      const { data, error } = await supabase
        .from("products")
        .update({ status: nextStatus })
        .eq("id", product.id)
        .select()
        .single();

      if (error) throw error;

      setMyItems((previous) =>
        previous.map((item) => item.id === product.id ? data : item)
      );
      setProducts((previous) =>
        nextStatus === "available"
          ? [data, ...previous.filter((item) => item.id !== product.id)]
          : previous.filter((item) => item.id !== product.id)
      );
      setAdminProducts((previous) =>
        previous.map((item) => item.id === product.id ? data : item)
      );
    } catch (error) {
      alert(error.message || "Unable to update this listing.");
    } finally {
      setStatusBusyId(null);
    }
  }
// PERMANENTLY DELETE SELLER'S OWN LISTING
async function deleteProduct(product) {
  const confirmed = window.confirm(
    `Are you sure you want to permanently delete "${product.name}"?`
  );

  if (!confirmed) return;

  setStatusBusyId(product.id);
  setDbError("");

  try {
    const { error } = await supabase
      .from("products")
      .delete()
      .eq("id", product.id)
      .eq("seller_id", user.id);

    if (error) throw error;

    setMyItems((previous) =>
      previous.filter((item) => item.id !== product.id)
    );

    setProducts((previous) =>
      previous.filter((item) => item.id !== product.id)
    );

    if (selectedProduct?.id === product.id) {
      setSelectedProduct(null);
    }

    alert("Your listing has been deleted successfully!");
  } catch (error) {
    alert(error.message || "Unable to delete this listing.");
  } finally {
    setStatusBusyId(null);
  }
}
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
      let imageUrl = null;

if (productImage) {
  const fileExtension = productImage.name.split(".").pop();
  const filePath = `${user.id}/${crypto.randomUUID()}.${fileExtension}`;

  const { error: uploadError } = await supabase.storage
    .from("product-images")
    .upload(filePath, productImage, {
      contentType: productImage.type,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data: publicUrlData } = supabase.storage
    .from("product-images")
    .getPublicUrl(filePath);

  imageUrl = publicUrlData.publicUrl;
}
      const newProduct = {
        seller_id: user.id,
        hostel: profile.hostel,
        name: form.name.trim(),
        category: form.category,
        price: Number(form.price),
        quantity: Number(form.quantity),
        room: profile.room,
        status: "available",
        image_url: imageUrl,
      };

      const { data, error } = await supabase
        .from("products")
        .insert([newProduct])
        .select()
        .single();

      if (error) throw error;

      setProducts((previous) => [data, ...previous]);
      setMyItems((previous) => [data, ...previous]);
      setProductImage(null);
setImagePreview("");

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
  if ((!profile || showProfileForm) && !adminMode) {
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
  onClick={() => setDarkMode((previous) => !previous)}
  title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
>
  {darkMode ? "☀️" : "🌙"}
</button>

{!adminMode && profile && (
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
        )}
      </header>

      <main>
        {adminMode ? (
          <section className="page-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
              <div>
                <p className="eyebrow">HOSTELMART CONTROL CENTER</p>
                <h1>Admin Dashboard</h1>
                <p className="form-subtitle">Manage listings across all hostels.</p>
              </div>
              <button className="primary-button" onClick={() => { setAdminMode(false); setShowProfileForm(false); }}>
                Exit Admin
              </button>
            </div>

            {dbError && <p className="entry-error" role="alert">{dbError}</p>}
            {loading ? <p>Loading all listings...</p> : adminProducts.length === 0 ? (
              <p className="empty-state">No listings found.</p>
            ) : (
            <div className="product-grid">
  {adminProducts.map((product) => (
    <article className="product-card" key={product.id}>
      <div
        className="product-image"
        style={{ backgroundColor: product.color || "#eaf3eb" }}
      >
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            className="product-photo"
          />
        ) : (
          <span>{product.emoji || "📦"}</span>
        )}

        <span className="available-label">{product.status}</span>
      </div>

      <div className="product-info">
        <p className="product-category">
          {product.hostel} · Room {product.room}
        </p>

        <h3>{product.name}</h3>

        <div className="product-bottom">
          <strong>₹{product.price}</strong>
          <span>{product.category}</span>
        </div>
                      <p>Status: {product.status}</p>
                      {product.status === "hidden" ? (
                        <button className="primary-button" disabled={statusBusyId === product.id} onClick={() => changeProductStatus(product, "available")}>
                          {statusBusyId === product.id ? "Restoring..." : "Restore listing"}
                        </button>
                      ) : (
                        <button className="primary-button" disabled={statusBusyId === product.id} onClick={() => changeProductStatus(product, "hidden")}>
                          {statusBusyId === product.id ? "Removing..." : "Remove listing"}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : selectedProduct ? (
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
  {selectedProduct.image_url ? (
    <img
      src={selectedProduct.image_url}
      alt={selectedProduct.name}
      className="product-photo"
    />
  ) : (
    selectedProduct.emoji || "📦"
  )}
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
               Pickup location: {selectedProduct.hostel} · Room {selectedProduct.room}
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
                <div className="photo-upload-section">
  <p className="form-label">Product Photo</p>

  <div className="photo-buttons">
    <label className="photo-button">
      📷 Take Photo
      <input
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            setProductImage(file);
            setImagePreview(URL.createObjectURL(file));
          }
        }}
      />
    </label>

    <label className="photo-button">
      🖼️ Choose from Gallery
      <input
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            setProductImage(file);
            setImagePreview(URL.createObjectURL(file));
          }
        }}
      />
    </label>
  </div>

  {imagePreview && (
    <div className="image-preview">
      <img src={imagePreview} alt="Product preview" />
      <button
        type="button"
        onClick={() => {
          setProductImage(null);
          setImagePreview("");
        }}
      >
        Remove Photo
      </button>
    </div>
  )}
</div>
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
            <p style={{ color: "red", fontSize: "20px" }}>
  
</p>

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
      {console.log("RENDERING MY ITEM:", product.name, product.status)}

      <div
        className="product-image"
        style={{
          backgroundColor: product.color || "#eaf3eb",
        }}
      >
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            className="product-photo"
          />
        ) : (
          <span>{product.emoji || "📦"}</span>
        )}
      </div>

      <div className="product-info">
        <h3>{product.name}</h3>

        <div className="product-bottom">
          <strong>₹{product.price}</strong>
          <span>Room {product.room}</span>
        </div>

        <p>Status: {product.status}</p>

        {product.status === "available" && (
          <button
            className="primary-button"
    disabled={statusBusyId === product.id}
    onClick={(event) => {
      event.stopPropagation();
      changeProductStatus(product, "sold");
    }}
  >
    {statusBusyId === product.id ? "Updating..." : "Mark as sold"}
  </button>
)}

<button
  className="primary-button"
  disabled={statusBusyId === product.id}
  onClick={(event) => {
    event.stopPropagation();
    deleteProduct(product);
  }}
>
  {statusBusyId === product.id ? "Deleting..." : "Delete listing"}
</button>

                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            <section className="welcome">
              <img
                className="hostel-hero-photo"
                src="/hostel-banner.png"
                alt="Students spending time together in their hostel room"
              />
              <div className="welcome-copy">
              <p className="eyebrow">
               YOUR CAMPUS MARKETPLACE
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
              </div>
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
                  <p>Recently listed across HostelMart</p>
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
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="product-photo"
                          onError={(event) => {
                            event.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <span>{product.emoji || "📦"}</span>
                      )}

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
  className="nav-item nav-sell"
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

<button
  className="nav-item"
  onClick={switchUser}
  disabled={entryBusy}
>
  <span className="nav-icon">⇄</span>
  <span>Switch User</span>
</button>

</nav>
      )}
    </div>
  );
}

export default App;