import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { formatMoney, parseCopAmount } from '../utils/formatters';

interface Props {
  kind: string | null;
  onClose: () => void;
  onOpenSaleForClient: (clientId: number) => void;
}

export const InventorySalesModals: React.FC<Props> = ({
  kind,
  onClose,
  onOpenSaleForClient,
}) => {
  const {
    db,
    isOwner,
    hasPermission,
    scopedClientIds,
    addProduct,
    deleteProduct,
    restockProduct,
    registerInventoryPurchase,
    addCatalogMeta,
    deleteCatalogMeta,
  } = usePortfolio();

  const canManageSales = isOwner || hasPermission('canRegisterLoans');
  const scopedClients = scopedClientIds
    ? db.clients.filter((c) => scopedClientIds.has(c.id))
    : db.clients;
  const scopedSales = scopedClientIds
    ? db.sales.filter((s) => scopedClientIds.has(s.clientId))
    : db.sales;

  // New Product
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pCost, setPCost] = useState('');
  const [pStock, setPStock] = useState('10');
  const [pBrand, setPBrand] = useState('Genérica');
  const [pCategory, setPCategory] = useState('Electrodomésticos');
  const [pSupplier, setPSupplier] = useState('Distribuidora Central');

  // Purchase (COP)
  const [purProdId, setPurProdId] = useState<number>(db.products[0]?.id || 0);
  const [purQty, setPurQty] = useState('5');
  const [purCost, setPurCost] = useState('50000');
  const [purSup, setPurSup] = useState('Distribuidora Central');
  const [purNote, setPurNote] = useState('');

  // Catalog Meta
  const initialMetaType: 'MARCA' | 'CATEGORIA' | 'PROVEEDOR' =
    kind === 'catalog_proveedor'
      ? 'PROVEEDOR'
      : kind === 'catalog_categoria'
      ? 'CATEGORIA'
      : 'MARCA';
  const [metaType, setMetaType] = useState<'MARCA' | 'CATEGORIA' | 'PROVEEDOR'>(
    initialMetaType
  );
  React.useEffect(() => {
    if (kind === 'catalog_marca') setMetaType('MARCA');
    else if (kind === 'catalog_proveedor') setMetaType('PROVEEDOR');
    else if (kind === 'catalog_categoria') setMetaType('CATEGORIA');
  }, [kind]);
  const [metaName, setMetaName] = useState('');

  if (!kind) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-neutral-100 pb-2">
          <h3 className="text-sm font-extrabold uppercase text-neutral-900">
            {kind === 'sell_to_client' && 'Seleccionar Cliente para Venta'}
            {kind === 'products' && 'Catálogo de Productos'}
            {kind === 'new_product' && 'Nuevo Producto'}
            {kind === 'stock' && 'Existencias de Inventario'}
            {(kind === 'catalog_meta' ||
              kind === 'catalog_marca' ||
              kind === 'catalog_proveedor' ||
              kind === 'catalog_categoria') &&
              'Marcas, Categorías y Proveedores'}
            {kind === 'purchases' && 'Compra de Inventario'}
            {(kind === 'sold_products' || kind === 'sales_report') &&
              'Reporte de Ventas'}
          </h3>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* SELL TO CLIENT */}
        {kind === 'sell_to_client' && (
          <div className="space-y-2 text-xs">
            {!canManageSales ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para registrar ventas o créditos.
              </div>
            ) : (
              scopedClients.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onClose();
                    onOpenSaleForClient(c.id);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-neutral-200 p-3 text-left hover:bg-blue-50"
                >
                  <div>
                    <div className="font-extrabold">{c.name}</div>
                    <div className="text-[11px] text-neutral-500">
                      {c.phone} · {c.routeCode}
                    </div>
                  </div>
                  <span className="font-bold text-[#1565C0]">Vender →</span>
                </button>
              ))
            )}
          </div>
        )}

        {/* PRODUCTS */}
        {kind === 'products' && (
          <div className="space-y-2 text-xs">
            {db.products.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
              >
                <div>
                  <div className="font-extrabold">{p.name}</div>
                  <div className="text-[11px] text-neutral-500">
                    {p.code} · {p.brand} · Stock: {p.stock}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <strong className="text-[#2E7D32]">
                    {formatMoney(p.price)}
                  </strong>
                  {isOwner && (
                    <button
                      onClick={() => deleteProduct(p.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* NEW PRODUCT */}
        {kind === 'new_product' && (
          <div className="space-y-2.5 text-xs">
            {!canManageSales ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para gestionar productos de inventario.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={pCode}
                    onChange={(e) => setPCode(e.target.value)}
                    placeholder="Código (PROD-06)"
                    className="h-9 rounded-lg border border-neutral-300 px-2.5"
                  />
                  <input
                    type="text"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="Nombre artículo"
                    className="h-9 rounded-lg border border-neutral-300 px-2.5"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    placeholder="Precio COP"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pCost}
                    onChange={(e) => setPCost(e.target.value)}
                    placeholder="Costo COP"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                  <input
                    type="number"
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    placeholder="Stock"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={pBrand}
                    onChange={(e) => setPBrand(e.target.value)}
                    placeholder="Marca"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                  <input
                    type="text"
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    placeholder="Categoría"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                  <input
                    type="text"
                    value={pSupplier}
                    onChange={(e) => setPSupplier(e.target.value)}
                    placeholder="Proveedor"
                    className="h-9 rounded-lg border border-neutral-300 px-2"
                  />
                </div>
                <button
                  onClick={() => {
                    if (!pName.trim()) return;
                    addProduct({
                      code: pCode,
                      name: pName,
                      price: parseCopAmount(pPrice),
                      costPrice: parseCopAmount(pCost),
                      stock: parseInt(pStock, 10) || 0,
                      brand: pBrand,
                      category: pCategory,
                      supplier: pSupplier,
                    });
                    setPCode('');
                    setPName('');
                    setPPrice('');
                    onClose();
                  }}
                  className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white"
                >
                  Guardar Producto
                </button>
              </>
            )}
          </div>
        )}

        {/* STOCK */}
        {kind === 'stock' && (
          <div className="space-y-2 text-xs">
            {!canManageSales ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para modificar existencias de inventario.
              </div>
            ) : (
              db.products.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
                >
                  <div>
                    <div className="font-bold">{p.name}</div>
                    <div className="text-[11px] text-neutral-500">
                      Disponible: <strong>{p.stock}</strong> uds
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {[1, 5, 10].map((q) => (
                      <button
                        key={q}
                        onClick={() => restockProduct(p.id, q)}
                        className="rounded-lg bg-green-50 px-2.5 py-1.5 font-extrabold text-[#2E7D32]"
                      >
                        +{q}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* CATALOG META */}
        {(kind === 'catalog_meta' ||
          kind === 'catalog_marca' ||
          kind === 'catalog_proveedor' ||
          kind === 'catalog_categoria') && (
          <div className="space-y-3 text-xs">
            {canManageSales && (
              <div className="flex gap-1.5">
                <select
                  value={metaType}
                  onChange={(e) =>
                    setMetaType(
                      e.target.value as 'MARCA' | 'CATEGORIA' | 'PROVEEDOR'
                    )
                  }
                  className="h-9 rounded-lg border border-neutral-300 bg-white px-2 font-bold"
                >
                  <option value="MARCA">MARCA</option>
                  <option value="CATEGORIA">CATEGORIA</option>
                  <option value="PROVEEDOR">PROVEEDOR</option>
                </select>
                <input
                  type="text"
                  value={metaName}
                  onChange={(e) => setMetaName(e.target.value)}
                  placeholder="Nombre..."
                  className="h-9 flex-1 rounded-lg border border-neutral-300 px-2.5"
                />
                <button
                  onClick={() => {
                    addCatalogMeta(metaType, metaName);
                    setMetaName('');
                  }}
                  className="rounded-lg bg-[#1565C0] px-3 font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}
            {db.catalogMeta.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2"
              >
                <span>
                  <strong className="text-[#C62828]">{m.type}</strong> ·{' '}
                  {m.name}
                </span>
                {isOwner && (
                  <button
                    onClick={() => deleteCatalogMeta(m.id)}
                    className="text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* PURCHASES */}
        {kind === 'purchases' && (
          <div className="space-y-3 text-xs">
            {!canManageSales ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para registrar compras de inventario.
              </div>
            ) : (
              <>
                <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
                  <select
                    value={purProdId}
                    onChange={(e) => setPurProdId(Number(e.target.value))}
                    className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 font-bold"
                  >
                    {db.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Stock: {p.stock})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={purQty}
                      onChange={(e) => setPurQty(e.target.value)}
                      placeholder="Cantidad"
                      className="h-9 rounded-lg border border-neutral-300 bg-white px-2"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={purCost}
                      onChange={(e) => setPurCost(e.target.value)}
                      placeholder="Costo Unit. COP"
                      className="h-9 rounded-lg border border-neutral-300 bg-white px-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={purSup}
                    onChange={(e) => setPurSup(e.target.value)}
                    placeholder="Proveedor"
                    className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5"
                  />
                  <input
                    type="text"
                    value={purNote}
                    onChange={(e) => setPurNote(e.target.value)}
                    placeholder="Nota compra"
                    className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5"
                  />
                  <button
                    onClick={() => {
                      registerInventoryPurchase({
                        productId: purProdId,
                        supplier: purSup,
                        quantity: parseInt(purQty, 10) || 1,
                        unitCost: parseCopAmount(purCost),
                        note: purNote,
                      });
                      setPurNote('');
                    }}
                    className="h-10 w-full rounded-lg bg-[#2E7D32] font-extrabold text-white"
                  >
                    Registrar Compra
                  </button>
                </div>
                {db.inventoryPurchases.map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between rounded-xl border border-neutral-200 p-2.5"
                  >
                    <div>
                      <div className="font-bold">
                        {p.quantity}x {p.productName}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {p.date} · {p.supplier}
                      </div>
                    </div>
                    <strong className="text-[#C62828]">
                      {formatMoney(p.totalCost)}
                    </strong>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* SALES REPORT */}
        {(kind === 'sold_products' || kind === 'sales_report') && (
          <div className="space-y-2 text-xs">
            <div className="rounded-xl bg-blue-50 p-3 text-center font-extrabold text-[#1565C0]">
              Total Ventas:{' '}
              {formatMoney(scopedSales.reduce((s, x) => s + x.total, 0))} (
              {scopedSales.length})
            </div>
            {scopedSales.map((s) => {
              const c = db.clients.find((x) => x.id === s.clientId);
              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-neutral-200 p-2.5"
                >
                  <div className="flex justify-between font-bold">
                    <span>
                      {c?.name || 'Cliente'} ({s.saleType})
                    </span>
                    <span className="text-[#2E7D32]">
                      {formatMoney(s.total)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-600">
                    {s.itemsSummary}
                  </div>
                </div>
              );
            })}
            {scopedSales.length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay ventas registradas aún.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
