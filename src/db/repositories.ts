import {salonDb} from './database';
import { reconcileCommissionPayoutsForInvoice } from './commission-adjustments';
import { calculateInvoiceCommission } from './commission-calculation';
import {appointmentInputSchema,customerInputSchema,serviceInputSchema,workflowEventInputSchema,employeeInputSchema,shiftInputSchema,commissionPolicyInputSchema,productInputSchema,supplierInputSchema,purchaseOrderInputSchema,receivePurchaseOrderInputSchema,taxPolicyInputSchema,invoiceInputSchema,paymentInputSchema,refundInputSchema,cashSessionOpenSchema,cashSessionCloseSchema,expenseInputSchema,customerGroupInputSchema,type CustomerGroupInput,type TaxPolicyInput,type InvoiceInput,type PaymentInput,type RefundInput,type CashSessionOpenInput,type CashSessionCloseInput,type ExpenseInput,type AppointmentInput,type CustomerInput,type ServiceInput,type WorkflowEventInput,type EmployeeInput,type ShiftInput,type CommissionPolicyInput,type ProductInput,type SupplierInput,type PurchaseOrderInput,type ReceivePurchaseOrderInput} from './schema';
import type {ActorContext,Appointment,AppointmentStatus,AuditEvent,Customer,CustomerGroup,Service,WorkflowEvent,Employee,WorkShift,CommissionPolicy,Product,Supplier,PurchaseOrder,InventoryLot,StockMovement,TaxPolicy,Invoice,Payment,Refund,CashSession,Expense,DeviceRecord,ChangeLog,SyncConflict,SyncCursor} from './types';
const id=()=>crypto.randomUUID(),now=()=>new Date().toISOString();
function assertActor(a:ActorContext){if(!a.salonId.trim()||!a.actorId.trim()||!a.deviceId.trim())throw Error('Thiếu ngữ cảnh salon/người thao tác/thiết bị.')}
function audit(a:ActorContext,type:AuditEvent['entityType'],entityId:string,action:AuditEvent['action'],summary:string):AuditEvent{return{id:id(),salonId:a.salonId,entityType:type,entityId,action,occurredAt:now(),actorId:a.actorId,deviceId:a.deviceId,summary}}
export const normalizePhone=(s:string|undefined)=>s?.replace(/\D/g,'')||null;
export const normalizeCustomerName=(s:string)=>s.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
export async function listCustomers(a:ActorContext){assertActor(a);return salonDb.customers.where('salonId').equals(a.salonId).filter(c=>!c.archivedAt).sortBy('normalizedName')}
export async function saveCustomer(a:ActorContext,input:CustomerInput,key?:string){assertActor(a);const d=customerInputSchema.parse(input),old=key?await salonDb.customers.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy khách hàng trong salon hiện tại.');for(const groupId of d.groupIds){const group=await salonDb.customerGroups.get(groupId);if(!group||group.salonId!==a.salonId||!group.active)throw Error('Nhóm khách hàng không hợp lệ hoặc đã ngừng hoạt động.')}const t=now(),c:Customer={id:old?.id??id(),salonId:a.salonId,fullName:d.fullName,normalizedName:normalizeCustomerName(d.fullName),phone:d.phone||null,normalizedPhone:normalizePhone(d.phone),email:d.email||null,notes:d.notes,groupIds:d.groupIds,customFields:d.customFields,archivedAt:null,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.customers,salonDb.auditEvents,async()=>{await salonDb.customers.put(c);await salonDb.auditEvents.add(audit(a,'customer',c.id,old?'updated':'created',old?'Cập nhật khách hàng':'Tạo khách hàng'))});return c}
export async function archiveCustomer(a:ActorContext,key:string){assertActor(a);const old=await salonDb.customers.get(key);if(!old||old.salonId!==a.salonId)throw Error('Không tìm thấy khách hàng.');const t=now();await salonDb.transaction('rw',salonDb.customers,salonDb.auditEvents,async()=>{await salonDb.customers.put({...old,archivedAt:t,updatedAt:t,updatedBy:a.actorId,deviceId:a.deviceId,revision:old.revision+1});await salonDb.auditEvents.add(audit(a,'customer',key,'archived','Lưu trữ khách hàng'))})}
export async function listAppointments(a:ActorContext){assertActor(a);return salonDb.appointments.where('salonId').equals(a.salonId).sortBy('startAt')}
export async function saveAppointment(a:ActorContext,input:AppointmentInput,key?:string){assertActor(a);const d=appointmentInputSchema.parse(input),old=key?await salonDb.appointments.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy lịch hẹn.');if(d.customerId){const c=await salonDb.customers.get(d.customerId);if(!c||c.salonId!==a.salonId||c.archivedAt)throw Error('Khách hàng không hợp lệ.')}for(const sid of d.serviceIds){const s=await salonDb.services.get(sid);if(!s||s.salonId!==a.salonId||!s.active)throw Error('Dịch vụ không tồn tại hoặc đã ngừng hoạt động.')}const t=now(),v:Appointment={id:old?.id??id(),salonId:a.salonId,customerId:d.customerId??null,customerNameSnapshot:d.customerNameSnapshot,customerPhoneSnapshot:d.customerPhoneSnapshot??null,startAt:d.startAt,endAt:d.endAt,status:old?.status??'scheduled',serviceIds:d.serviceIds,depositAmount:d.depositAmount,notes:d.notes,cancelledAt:old?.cancelledAt??null,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.appointments,salonDb.auditEvents,async()=>{if(v.customerId){const overlap=await salonDb.appointments.where('salonId').equals(a.salonId).filter(row=>row.id!==v.id&&row.customerId===v.customerId&&row.status!=='cancelled'&&row.status!=='no_show'&&Date.parse(v.startAt)<Date.parse(row.endAt)&&Date.parse(v.endAt)>Date.parse(row.startAt)).first();if(overlap)throw Error('Khách hàng đã có lịch hẹn trùng thời gian.');}await salonDb.appointments.put(v);await salonDb.auditEvents.add(audit(a,'appointment',v.id,old?'updated':'created',old?'Cập nhật lịch hẹn':'Tạo lịch hẹn'))});return v}
const transitions:Record<AppointmentStatus,AppointmentStatus[]>={scheduled:['confirmed','cancelled','no_show'],confirmed:['checked_in','cancelled','no_show'],checked_in:['in_service','cancelled'],in_service:['completed'],completed:[],cancelled:[],no_show:[]};
export async function changeAppointmentStatus(a:ActorContext,key:string,next:AppointmentStatus){assertActor(a);const old=await salonDb.appointments.get(key);if(!old||old.salonId!==a.salonId)throw Error('Không tìm thấy lịch hẹn.');if(!transitions[old.status].includes(next))throw Error('Chuyển trạng thái không hợp lệ.');const t=now(),v={...old,status:next,cancelledAt:next==='cancelled'?t:old.cancelledAt,updatedAt:t,updatedBy:a.actorId,deviceId:a.deviceId,revision:old.revision+1};await salonDb.transaction('rw',salonDb.appointments,salonDb.auditEvents,async()=>{await salonDb.appointments.put(v);await salonDb.auditEvents.add(audit(a,'appointment',key,'status_changed','Chuyển trạng thái: '+next))});return v}
export async function listServices(a:ActorContext){assertActor(a);return salonDb.services.where('salonId').equals(a.salonId).sortBy('name')}
export async function saveService(a:ActorContext,input:ServiceInput,key?:string){assertActor(a);const d=serviceInputSchema.parse(input),old=key?await salonDb.services.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy dịch vụ.');const t=now(),v:Service={id:old?.id??id(),salonId:a.salonId,...d,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.services,salonDb.auditEvents,async()=>{await salonDb.services.put(v);await salonDb.auditEvents.add(audit(a,'service',v.id,old?'updated':'created',old?'Cập nhật dịch vụ':'Tạo dịch vụ'))});return v}
export async function recordWorkflowEvent(a:ActorContext,input:WorkflowEventInput){assertActor(a);const d=workflowEventInputSchema.parse(input),appointment=await salonDb.appointments.get(d.appointmentId);if(!appointment||appointment.salonId!==a.salonId)throw Error('Không tìm thấy lịch hẹn thuộc salon hiện tại.');if(d.serviceId&&!appointment.serviceIds.includes(d.serviceId))throw Error('Dịch vụ không thuộc lịch hẹn.');let employeeNameSnapshot:string|null=null;if(d.employeeId){const employee=await salonDb.employees.get(d.employeeId);if(!employee||employee.salonId!==a.salonId||employee.status!=='active')throw Error('Nhân viên thực hiện không hợp lệ trong salon hiện tại.');employeeNameSnapshot=employee.fullName;}const e:WorkflowEvent={id:id(),salonId:a.salonId,appointmentId:d.appointmentId,serviceId:d.serviceId??null,eventType:d.eventType,occurredAt:now(),actorId:a.actorId,deviceId:a.deviceId,employeeId:d.employeeId??null,employeeNameSnapshot,note:d.note,formula:d.formula??null};await salonDb.transaction('rw',salonDb.workflowEvents,salonDb.auditEvents,async()=>{await salonDb.workflowEvents.add(e);await salonDb.auditEvents.add(audit(a,'workflow',e.id,'event_recorded','Ghi nhận quy trình '+e.eventType))});return e}
export async function listWorkflowEvents(a:ActorContext,appointmentId:string){assertActor(a);const ap=await salonDb.appointments.get(appointmentId);if(!ap||ap.salonId!==a.salonId)throw Error('Không tìm thấy lịch hẹn.');return salonDb.workflowEvents.where('[salonId+appointmentId]').equals([a.salonId,appointmentId]).sortBy('occurredAt')}
export async function listEmployees(a:ActorContext){assertActor(a);return salonDb.employees.where('salonId').equals(a.salonId).sortBy('fullName')}
export async function saveEmployee(a:ActorContext,input:EmployeeInput,key?:string){assertActor(a);const d=employeeInputSchema.parse(input),old=key?await salonDb.employees.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy nhân viên.');const t=now(),v:Employee={id:old?.id??id(),salonId:a.salonId,...d,phone:d.phone||null,email:d.email||null,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.employees,salonDb.auditEvents,async()=>{await salonDb.employees.put(v);await salonDb.auditEvents.add(audit(a,'employee',v.id,old?'updated':'created',old?'Cập nhật nhân viên':'Tạo nhân viên'))});return v}
export async function listShifts(a:ActorContext){assertActor(a);return salonDb.workShifts.where('salonId').equals(a.salonId).sortBy('startAt')}
export async function saveShift(a:ActorContext,input:ShiftInput,key?:string){assertActor(a);const d=shiftInputSchema.parse(input),employee=await salonDb.employees.get(d.employeeId),old=key?await salonDb.workShifts.get(key):undefined;if(!employee||employee.salonId!==a.salonId||employee.status!=='active')throw Error('Nhân viên không hợp lệ hoặc đã ngừng hoạt động.');if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy ca làm.');const conflicts=await salonDb.workShifts.where('salonId').equals(a.salonId).filter(s=>s.employeeId===d.employeeId&&s.id!==key&&s.status!=='cancelled'&&s.status!=='completed'&&Date.parse(d.startAt)<Date.parse(s.endAt)&&Date.parse(d.endAt)>Date.parse(s.startAt)).first();if(conflicts)throw Error('Ca làm bị trùng thời gian với ca khác của nhân viên.');const t=now(),v:WorkShift={id:old?.id??id(),salonId:a.salonId,...d,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.workShifts,salonDb.auditEvents,async()=>{await salonDb.workShifts.put(v);await salonDb.auditEvents.add(audit(a,'shift',v.id,old?'updated':'created',old?'Cập nhật ca làm':'Tạo ca làm'))});return v}
export async function listCommissionPolicies(a:ActorContext){assertActor(a);return salonDb.commissionPolicies.where('salonId').equals(a.salonId).sortBy('effectiveFrom')}
export async function saveCommissionPolicy(a:ActorContext,input:CommissionPolicyInput,key?:string){
 assertActor(a)
 const d=commissionPolicyInputSchema.parse(input),old=key?await salonDb.commissionPolicies.get(key):undefined
 if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy chính sách hoa hồng.')
 if(d.employeeId){const e=await salonDb.employees.get(d.employeeId);if(!e||e.salonId!==a.salonId)throw Error('Nhân viên không thuộc salon.')}
 if(d.serviceId){const service=await salonDb.services.get(d.serviceId);if(!service||service.salonId!==a.salonId)throw Error('Dịch vụ không thuộc salon.')}
 const t=now()
 let result:CommissionPolicy|undefined
 await salonDb.transaction('rw',salonDb.commissionPolicies,salonDb.auditEvents,async()=>{
  if(old&&!d.active){
   if(!old.active)throw Error('Chính sách hoa hồng này đã ngừng hiệu lực.')
   const closeAt=d.effectiveTo??t
   if(Date.parse(closeAt)<=Date.parse(old.effectiveFrom))throw Error('Ngày kết thúc phải sau ngày bắt đầu chính sách.')
   result={...old,effectiveTo:closeAt,active:false,updatedAt:t,revision:old.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.commissionPolicies.put(result)
   await salonDb.auditEvents.add(audit(a,'commission',old.id,'updated','Đóng phiên bản chính sách hoa hồng'))
   return
  }
  const activeRows=await salonDb.commissionPolicies.where('salonId').equals(a.salonId)
   .filter(row=>row.active&&!row.effectiveTo&&row.employeeId===(d.employeeId??null)&&row.serviceId===(d.serviceId??null)&&row.id!==old?.id).toArray()
  const sameScopeOld=Boolean(old?.active&&old.employeeId===(d.employeeId??null)&&old.serviceId===(d.serviceId??null))
  if(activeRows.length>(sameScopeOld?0:1))throw Error('Có nhiều phiên bản hoa hồng đang mở cho cùng phạm vi. Cần rà soát lịch sử trước khi sửa.')
  const toClose=[...(old?.active?[old]:[]),...activeRows]
  for(const previous of toClose){
   if(Date.parse(d.effectiveFrom)<=Date.parse(previous.effectiveFrom))throw Error('Phiên bản mới phải có ngày hiệu lực sau phiên bản đang áp dụng.')
   const closed:CommissionPolicy={...previous,effectiveTo:d.effectiveFrom,active:false,updatedAt:t,revision:previous.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.commissionPolicies.put(closed)
   await salonDb.auditEvents.add(audit(a,'commission',closed.id,'updated','Đóng phiên bản hoa hồng cũ đến '+d.effectiveFrom))
  }
  const value:CommissionPolicy={id:id(),salonId:a.salonId,...d,employeeId:d.employeeId??null,serviceId:d.serviceId??null,effectiveTo:d.effectiveTo??null,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
  await salonDb.commissionPolicies.add(value)
  await salonDb.auditEvents.add(audit(a,'commission',value.id,'created','Tạo phiên bản chính sách hoa hồng mới'))
  result=value
 })
 if(!result)throw Error('Không lưu được chính sách hoa hồng.')
 return result
}
export async function listProducts(a:ActorContext){assertActor(a);return salonDb.products.where('salonId').equals(a.salonId).sortBy('name')}
export async function saveProduct(a:ActorContext,input:ProductInput,key?:string){assertActor(a);const d=productInputSchema.parse(input),old=key?await salonDb.products.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy sản phẩm.');const sku=d.sku||null;if(sku){const duplicate=await salonDb.products.where('salonId').equals(a.salonId).filter(p=>p.sku===sku&&p.id!==key).first();if(duplicate)throw Error('Mã SKU đã tồn tại trong salon.')}const t=now(),v:Product={id:old?.id??id(),salonId:a.salonId,...d,salePriceVnd:d.salePriceVnd,customFields:d.customFields,sku,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.products,salonDb.auditEvents,async()=>{await salonDb.products.put(v);await salonDb.auditEvents.add(audit(a,'product',v.id,old?'updated':'created',old?'Cập nhật sản phẩm':'Tạo sản phẩm'))});return v}

export async function createProductWithOpeningStock(a:ActorContext,input:ProductInput,quantity:number,unitCostVnd:number){
 assertActor(a)
 if(!Number.isFinite(quantity)||quantity<=0||quantity>1_000_000)throw Error('Số lượng nhập ban đầu phải lớn hơn 0 và không vượt 1.000.000.')
 if(!Number.isFinite(unitCostVnd)||unitCostVnd<0||unitCostVnd>1_000_000_000)throw Error('Giá vốn đơn vị không hợp lệ.')
 const d=productInputSchema.parse(input)
 const sku=d.sku||null
 if(sku){const duplicate=await salonDb.products.where('salonId').equals(a.salonId).filter(p=>p.sku===sku).first();if(duplicate)throw Error('Mã SKU đã tồn tại trong salon.')}
 const t=now(),productId=id(),lotId=id(),code='OPENING-'+(sku??productId.slice(0,8))
 const product:Product={id:productId,salonId:a.salonId,...d,salePriceVnd:d.salePriceVnd,customFields:d.customFields,sku,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 const lot:InventoryLot={id:lotId,salonId:a.salonId,productId,supplierId:null,purchaseOrderId:null,lotCode:code,receivedAt:t,expiresAt:null,quantityReceived:quantity,quantityRemaining:quantity,unitCostVnd,status:'active',createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 const movement:StockMovement={id:id(),salonId:a.salonId,productId,lotId,movementType:'receipt',direction:'in',quantity,unitCostVnd,occurredAt:t,sourceId:null,notes:'Tồn đầu kỳ được Owner xác nhận khi thêm sản phẩm',createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',salonDb.products,salonDb.inventoryLots,salonDb.stockMovements,salonDb.auditEvents,async()=>{await salonDb.products.add(product);await salonDb.inventoryLots.add(lot);await salonDb.stockMovements.add(movement);await salonDb.auditEvents.add(audit(a,'product',productId,'created','Tạo sản phẩm '+product.name));await salonDb.auditEvents.add(audit(a,'inventory_lot',lotId,'received','Nhập tồn đầu kỳ '+code));await salonDb.auditEvents.add(audit(a,'stock_movement',movement.id,'received','Nhập tồn đầu kỳ '+product.name))})
 return product
}
export async function listSuppliers(a:ActorContext){assertActor(a);return salonDb.suppliers.where('salonId').equals(a.salonId).filter(s=>!s.archivedAt).sortBy('name')}
export async function saveSupplier(a:ActorContext,input:SupplierInput,key?:string){assertActor(a);const d=supplierInputSchema.parse(input),old=key?await salonDb.suppliers.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy nhà cung cấp.');const t=now(),v:Supplier={id:old?.id??id(),salonId:a.salonId,...d,phone:d.phone||null,email:d.email||null,archivedAt:null,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.suppliers,salonDb.auditEvents,async()=>{await salonDb.suppliers.put(v);await salonDb.auditEvents.add(audit(a,'supplier',v.id,old?'updated':'created',old?'Cập nhật nhà cung cấp':'Tạo nhà cung cấp'))});return v}
export async function archiveSupplier(a:ActorContext,key:string){assertActor(a);const old=await salonDb.suppliers.get(key);if(!old||old.salonId!==a.salonId||old.archivedAt)throw Error('Không tìm thấy nhà cung cấp đang hoạt động.');const openOrder=await salonDb.purchaseOrders.where('salonId').equals(a.salonId).filter(p=>p.supplierId===key&&['submitted','partially_received'].includes(p.status)).first();if(openOrder)throw Error('Không thể lưu trữ nhà cung cấp khi còn đơn mua hàng chưa nhận đủ. Hãy xử lý đơn '+openOrder.orderNumber+' trước.');const t=now(),v:Supplier={...old,archivedAt:t,updatedAt:t,revision:old.revision+1,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.suppliers,salonDb.auditEvents,async()=>{await salonDb.suppliers.put(v);await salonDb.auditEvents.add(audit(a,'supplier',key,'archived','Lưu trữ nhà cung cấp '+old.name))});return v}
export async function createPurchaseOrder(a:ActorContext,input:PurchaseOrderInput){assertActor(a);const d=purchaseOrderInputSchema.parse(input),supplier=await salonDb.suppliers.get(d.supplierId);if(!supplier||supplier.salonId!==a.salonId||supplier.archivedAt)throw Error('Nhà cung cấp không hợp lệ.');const existing=await salonDb.purchaseOrders.where('salonId').equals(a.salonId).filter(p=>p.orderNumber===d.orderNumber).first();if(existing)throw Error('Mã đơn mua hàng đã tồn tại.');let total=0;const lines=d.lines.map(line=>{total+=line.quantity*line.unitCostVnd;return{...line,receivedQuantity:0,productNameSnapshot:''}});for(const line of lines){const p=await salonDb.products.get(line.productId);if(!p||p.salonId!==a.salonId||!p.active)throw Error('Sản phẩm trong đơn không hợp lệ.');line.productNameSnapshot=p.name}const t=now(),v:PurchaseOrder={id:id(),salonId:a.salonId,supplierId:supplier.id,supplierNameSnapshot:supplier.name,orderNumber:d.orderNumber,status:'submitted',orderedAt:d.orderedAt,expectedAt:d.expectedAt??null,receivedAt:null,lines,totalAmountVnd:Math.round(total),notes:d.notes,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.purchaseOrders,salonDb.auditEvents,async()=>{await salonDb.purchaseOrders.add(v);await salonDb.auditEvents.add(audit(a,'purchase_order',v.id,'created','Tạo đơn mua hàng '+v.orderNumber))});return v}
export async function listPurchaseOrders(a:ActorContext){assertActor(a);return salonDb.purchaseOrders.where('salonId').equals(a.salonId).sortBy('orderedAt')}
export async function cancelPurchaseOrder(a:ActorContext,key:string){assertActor(a);const old=await salonDb.purchaseOrders.get(key);if(!old||old.salonId!==a.salonId)throw Error('Không tìm thấy đơn mua hàng.');if(!['submitted','partially_received'].includes(old.status))throw Error('Chỉ có thể hủy đơn đang chờ nhận hoặc nhận một phần.');const t=now(),v:PurchaseOrder={...old,status:'cancelled',updatedAt:t,revision:old.revision+1,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.purchaseOrders,salonDb.auditEvents,async()=>{await salonDb.purchaseOrders.put(v);await salonDb.auditEvents.add(audit(a,'purchase_order',key,'status_changed','Hủy đơn mua hàng '+old.orderNumber+'; giữ nguyên số hàng đã nhận'))});return v}
export async function receivePurchaseOrder(a:ActorContext,input:ReceivePurchaseOrderInput){assertActor(a);const d=receivePurchaseOrderInputSchema.parse(input),order=await salonDb.purchaseOrders.get(d.purchaseOrderId);if(!order||order.salonId!==a.salonId)throw Error('Không tìm thấy đơn mua hàng.');if(!['submitted','partially_received'].includes(order.status))throw Error('Đơn mua hàng không ở trạng thái có thể nhận.');const updatedLines=order.lines.map(line=>({...line}));const t=now();await salonDb.transaction('rw',salonDb.purchaseOrders,salonDb.products,salonDb.inventoryLots,salonDb.stockMovements,salonDb.auditEvents,async()=>{for(const received of d.lines){const line=updatedLines.find(x=>x.productId===received.productId);if(!line)throw Error('Sản phẩm không nằm trong đơn mua hàng.');if(received.quantity>line.quantity-line.receivedQuantity)throw Error('Số lượng nhận vượt số lượng còn lại của đơn.');const product=await salonDb.products.get(received.productId);if(!product||product.salonId!==a.salonId)throw Error('Sản phẩm không thuộc salon.');if(product.trackingMode==='lot'&&!received.lotCode.trim())throw Error('Sản phẩm theo dõi theo lô bắt buộc có mã lô.');const lotId=id(),code=received.lotCode.trim()||('SIMPLE-'+lotId.slice(0,8)),base={salonId:a.salonId,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};const lot:InventoryLot={id:lotId,...base,productId:product.id,supplierId:order.supplierId,purchaseOrderId:order.id,lotCode:code,receivedAt:t,expiresAt:received.expiresAt??null,quantityReceived:received.quantity,quantityRemaining:received.quantity,unitCostVnd:line.unitCostVnd,status:'active'};const movement:StockMovement={id:id(),...base,productId:product.id,lotId,movementType:'receipt',direction:'in',quantity:received.quantity,unitCostVnd:line.unitCostVnd,occurredAt:t,sourceId:order.id,notes:'Nhận hàng từ đơn '+order.orderNumber};line.receivedQuantity+=received.quantity;await salonDb.inventoryLots.add(lot);await salonDb.stockMovements.add(movement);await salonDb.auditEvents.add(audit(a,'inventory_lot',lot.id,'received','Nhận lô '+code));await salonDb.auditEvents.add(audit(a,'stock_movement',movement.id,'received','Nhập kho '+product.name))}const complete=updatedLines.every(x=>x.receivedQuantity>=x.quantity);const partial=updatedLines.some(x=>x.receivedQuantity>0);const updated:PurchaseOrder={...order,lines:updatedLines,status:complete?'received':partial?'partially_received':'submitted',receivedAt:complete?t:null,updatedAt:t,revision:order.revision+1,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.purchaseOrders.put(updated);await salonDb.auditEvents.add(audit(a,'purchase_order',order.id,'received','Cập nhật nhận hàng '+order.orderNumber))});return salonDb.purchaseOrders.get(order.id)}
export async function listInventoryLots(a:ActorContext,productId?:string){assertActor(a);return salonDb.inventoryLots.where('salonId').equals(a.salonId).filter(l=>!productId||l.productId===productId).sortBy('expiresAt')}
export async function listStockMovements(a:ActorContext){assertActor(a);return salonDb.stockMovements.where('salonId').equals(a.salonId).sortBy('occurredAt')}
export async function listStockMovements(a:ActorContext,productId?:string){assertActor(a);return salonDb.stockMovements.where('salonId').equals(a.salonId).filter(m=>!productId||m.productId===productId).sortBy('occurredAt')}

/** Owner-confirmed standalone material usage; consumes FEFO lots and writes an auditable stock movement. */
export async function recordMaterialConsumption(a:ActorContext,productId:string,quantity:number,serviceName:string){
 assertActor(a)
 if(!productId.trim()||!Number.isFinite(quantity)||quantity<=0||quantity>1_000_000)throw Error('Số lượng vật tư không hợp lệ.')
 const safeServiceName=serviceName.trim().slice(0,120)
 if(safeServiceName.length<2)throw Error('Cần nêu dịch vụ hoặc công việc sử dụng vật tư.')
 const product=await salonDb.products.get(productId)
 if(!product||product.salonId!==a.salonId||!product.active)throw Error('Không tìm thấy vật tư đang kinh doanh trong salon hiện tại.')
 const t=now()
 let remainingStock=0
 await salonDb.transaction('rw',salonDb.inventoryLots,salonDb.stockMovements,salonDb.auditEvents,async()=>{
  const lots=await salonDb.inventoryLots.where('salonId').equals(a.salonId).filter(lot=>lot.productId===productId&&lot.status==='active'&&lot.quantityRemaining>0&&(!lot.expiresAt||Date.parse(lot.expiresAt)>=Date.parse(t))).toArray()
  lots.sort((left,right)=>{if(!left.expiresAt)return 1;if(!right.expiresAt)return -1;return Date.parse(left.expiresAt)-Date.parse(right.expiresAt)})
  const available=lots.reduce((total,lot)=>total+lot.quantityRemaining,0)
  if(available+1e-9<quantity)throw Error('Tồn kho '+product.name+' không đủ. Hiện còn '+available+' '+product.unit+', không thể ghi nhận dùng '+quantity+' '+product.unit+'.')
  let leftToConsume=quantity
  for(const lot of lots){
   if(leftToConsume<=1e-9)break
   const used=Math.min(leftToConsume,lot.quantityRemaining)
   const left=Math.max(0,lot.quantityRemaining-used)
   await salonDb.inventoryLots.put({...lot,quantityRemaining:left,status:left===0?'depleted':'active',updatedAt:t,revision:lot.revision+1,updatedBy:a.actorId,deviceId:a.deviceId})
   const movement:StockMovement={id:id(),salonId:a.salonId,productId,lotId:lot.id,movementType:'service_consumption',direction:'out',quantity:used,unitCostVnd:lot.unitCostVnd,occurredAt:t,sourceId:null,notes:'ENA ghi nhận vật tư tiêu hao cho dịch vụ '+safeServiceName+' (xuất kho độc lập, không gắn hóa đơn)',createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.stockMovements.add(movement)
   await salonDb.auditEvents.add(audit(a,'stock_movement',movement.id,'event_recorded','Xuất '+used+' '+product.unit+' '+product.name+' cho '+safeServiceName))
   leftToConsume-=used
  }
  remainingStock=available-quantity
 })
 return {product,quantity,remainingStock}
}

export async function listTaxPolicies(a:ActorContext){assertActor(a);return salonDb.taxPolicies.where('salonId').equals(a.salonId).sortBy('effectiveFrom')}
export async function saveTaxPolicy(a:ActorContext,input:TaxPolicyInput,key?:string){
 assertActor(a)
 const d=taxPolicyInputSchema.parse(input),old=key?await salonDb.taxPolicies.get(key):undefined
 if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy chính sách thuế.')
 const t=now()
 let result:TaxPolicy|undefined
 await salonDb.transaction('rw',salonDb.taxPolicies,salonDb.auditEvents,async()=>{
  if(old&&!d.active){
   if(!old.active)throw Error('Chính sách thuế này đã ngừng hiệu lực.')
   const closeAt=d.effectiveTo??t
   if(Date.parse(closeAt)<=Date.parse(old.effectiveFrom))throw Error('Ngày kết thúc phải sau ngày bắt đầu chính sách thuế.')
   result={...old,effectiveTo:closeAt,active:false,updatedAt:t,revision:old.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.taxPolicies.put(result)
   await salonDb.auditEvents.add(audit(a,'tax_policy',old.id,'updated','Đóng phiên bản chính sách thuế'))
   return
  }
  const activeRows=await salonDb.taxPolicies.where('salonId').equals(a.salonId)
   .filter(row=>row.active&&!row.effectiveTo&&row.id!==old?.id).toArray()
  if(activeRows.length>(old?.active?0:1))throw Error('Có nhiều phiên bản thuế đang mở. Cần rà soát lịch sử trước khi sửa.')
  const toClose=[...(old?.active?[old]:[]),...activeRows]
  for(const previous of toClose){
   if(Date.parse(d.effectiveFrom)<=Date.parse(previous.effectiveFrom))throw Error('Phiên bản thuế mới phải có ngày hiệu lực sau phiên bản đang áp dụng.')
   const closed:TaxPolicy={...previous,effectiveTo:d.effectiveFrom,active:false,updatedAt:t,revision:previous.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.taxPolicies.put(closed)
   await salonDb.auditEvents.add(audit(a,'tax_policy',closed.id,'updated','Đóng phiên bản thuế cũ đến '+d.effectiveFrom))
  }
  const value:TaxPolicy={id:id(),salonId:a.salonId,...d,effectiveTo:d.effectiveTo??null,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
  await salonDb.taxPolicies.add(value)
  await salonDb.auditEvents.add(audit(a,'tax_policy',value.id,'created','Tạo phiên bản chính sách thuế mới'))
  result=value
 })
 if(!result)throw Error('Không lưu được chính sách thuế.')
 return result
}
export async function listInvoices(a:ActorContext){assertActor(a);return salonDb.invoices.where('salonId').equals(a.salonId).sortBy('issuedAt')}
export async function createInvoice(a:ActorContext,input:InvoiceInput){
 assertActor(a)
 const d=invoiceInputSchema.parse(input)
 const existing=await salonDb.invoices.where('salonId').equals(a.salonId).filter(x=>x.invoiceNumber===d.invoiceNumber).first()
 if(existing)throw Error('Số hóa đơn đã tồn tại.')
 if(d.customerId){const customer=await salonDb.customers.get(d.customerId);if(!customer||customer.salonId!==a.salonId||customer.archivedAt)throw Error('Khách hàng không hợp lệ.')}
 const policy=(await salonDb.taxPolicies.where('salonId').equals(a.salonId).filter(p=>(p.active||Boolean(p.effectiveTo))&&Date.parse(p.effectiveFrom)<=Date.parse(d.issuedAt)&&(!p.effectiveTo||Date.parse(p.effectiveTo)>Date.parse(d.issuedAt))).sortBy('effectiveFrom')).at(-1)
 const rate=policy?.ratePercent??0,inclusive=policy?.inclusive??false
 let subtotal=0,discount=0,tax=0
 const resolved:Invoice['lines']=[]
 for(const line of d.lines){
  if(line.lineType==='service'){const service=await salonDb.services.get(line.referenceId!);if(!service||service.salonId!==a.salonId||!service.active)throw Error('Dịch vụ trong hóa đơn không hợp lệ.')}
  if(line.lineType==='product'){const product=await salonDb.products.get(line.referenceId!);if(!product||product.salonId!==a.salonId||!product.active)throw Error('Sản phẩm trong hóa đơn không hợp lệ.')}const resolvedConsumptions=[];if(line.lineType==='service'){for(const consumption of line.consumptions??[]){const product=await salonDb.products.get(consumption.productId);if(!product||product.salonId!==a.salonId||!product.active)throw Error('Vật tư tiêu hao không hợp lệ trong salon hiện tại.');resolvedConsumptions.push({productId:product.id,productNameSnapshot:product.name,quantity:consumption.quantity})}}
  let employeeNameSnapshot:string|null=null
  if(line.employeeId){const employee=await salonDb.employees.get(line.employeeId);if(!employee||employee.salonId!==a.salonId||employee.status!=='active')throw Error('Nhân viên thực hiện không hợp lệ trong salon hiện tại.');employeeNameSnapshot=employee.fullName}
  const lineRate=line.taxRatePercent??rate,lineInclusive=line.taxInclusive??inclusive;const gross=Math.round(line.quantity*line.unitPriceVnd),net=gross-line.discountVnd,taxVnd=Math.round(lineInclusive?net*lineRate/(100+lineRate):net*lineRate/100),totalVnd=lineInclusive?net:net+taxVnd
  subtotal+=gross;discount+=line.discountVnd;tax+=taxVnd
  resolved.push({id:id(),...line,referenceId:line.referenceId??null,employeeId:line.employeeId??null,employeeNameSnapshot,consumptions:resolvedConsumptions,taxRatePercent:lineRate,taxInclusive:lineInclusive,taxVnd,totalVnd})
 }
 const t=now(),invoiceId=id()
 const v:Invoice={id:invoiceId,salonId:a.salonId,invoiceNumber:d.invoiceNumber,customerId:d.customerId??null,customerNameSnapshot:d.customerNameSnapshot,customerPhoneSnapshot:d.customerPhoneSnapshot??null,status:'issued',issuedAt:d.issuedAt,subtotalVnd:subtotal,discountVnd:discount,taxVnd:tax,totalVnd:resolved.reduce((sum,l)=>sum+l.totalVnd,0),amountPaidVnd:0,lines:resolved,notes:d.notes,voidedAt:null,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',salonDb.invoices,salonDb.inventoryLots,salonDb.stockMovements,salonDb.auditEvents,async()=>{
  for(const line of resolved.filter(x=>x.lineType==='product')){
   let remaining=line.quantity
   const lots=await salonDb.inventoryLots.where('salonId').equals(a.salonId).filter(l=>l.productId===line.referenceId&&l.status==='active'&&l.quantityRemaining>0&&(!l.expiresAt||Date.parse(l.expiresAt)>Date.parse(d.issuedAt))).toArray()
   lots.sort((x,y)=>{if(!x.expiresAt)return 1;if(!y.expiresAt)return -1;return Date.parse(x.expiresAt)-Date.parse(y.expiresAt)})
   for(const lot of lots){if(remaining<=0)break;const used=Math.min(remaining,lot.quantityRemaining),left=lot.quantityRemaining-used;await salonDb.inventoryLots.put({...lot,quantityRemaining:left,status:left===0?'depleted':'active',updatedAt:t,revision:lot.revision+1,updatedBy:a.actorId,deviceId:a.deviceId});const movement:StockMovement={id:id(),salonId:a.salonId,productId:line.referenceId!,lotId:lot.id,movementType:'retail_sale',direction:'out',quantity:used,unitCostVnd:lot.unitCostVnd,occurredAt:d.issuedAt,sourceId:invoiceId,notes:'Xuất bán từ hóa đơn '+d.invoiceNumber,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.stockMovements.add(movement);await salonDb.auditEvents.add(audit(a,'stock_movement',movement.id,'event_recorded','Xuất kho bán hàng '+line.description));remaining-=used}
   if(remaining>0)throw Error('Tồn kho không đủ cho sản phẩm: '+line.description)
  }
  for(const line of resolved.filter(x=>x.lineType==='service')){
   for(const consumption of line.consumptions??[]){
    let remaining=consumption.quantity
    const lots=await salonDb.inventoryLots.where('salonId').equals(a.salonId).filter(l=>l.productId===consumption.productId&&l.status==='active'&&l.quantityRemaining>0&&(!l.expiresAt||Date.parse(l.expiresAt)>Date.parse(d.issuedAt))).toArray()
    lots.sort((x,y)=>{if(!x.expiresAt)return 1;if(!y.expiresAt)return -1;return Date.parse(x.expiresAt)-Date.parse(y.expiresAt)})
    for(const lot of lots){if(remaining<=0)break;const used=Math.min(remaining,lot.quantityRemaining),left=lot.quantityRemaining-used;await salonDb.inventoryLots.put({...lot,quantityRemaining:left,status:left===0?'depleted':'active',updatedAt:t,revision:lot.revision+1,updatedBy:a.actorId,deviceId:a.deviceId});const movement:StockMovement={id:id(),salonId:a.salonId,productId:consumption.productId,lotId:lot.id,movementType:'service_consumption',direction:'out',quantity:used,unitCostVnd:lot.unitCostVnd,occurredAt:d.issuedAt,sourceId:invoiceId,notes:'Vật tư tiêu hao cho dịch vụ '+line.description+' · hóa đơn '+d.invoiceNumber,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.stockMovements.add(movement);await salonDb.auditEvents.add(audit(a,'stock_movement',movement.id,'event_recorded','Xuất vật tư dịch vụ '+consumption.productNameSnapshot));remaining-=used}
    if(remaining>0)throw Error('Tồn kho không đủ vật tư '+consumption.productNameSnapshot+' cho dịch vụ '+line.description)
   }
  }
  await salonDb.invoices.add(v)
  await salonDb.auditEvents.add(audit(a,'invoice',v.id,'created','Tạo hóa đơn '+v.invoiceNumber))
 })
 return v
}

export async function voidInvoice(a:ActorContext,key:string,reason:string){
 assertActor(a)
 const old=await salonDb.invoices.get(key)
 if(!old||old.salonId!==a.salonId||old.status==='void')throw Error('Không tìm thấy hóa đơn còn hiệu lực.')
 if(old.status!=='issued'||old.amountPaidVnd>0)throw Error('Chỉ có thể hủy hóa đơn chưa thu tiền. Hóa đơn đã thu tiền phải xử lý bằng quy trình hoàn tiền.')
 const safeReason=reason.trim().slice(0,500)
 if(safeReason.length<3)throw Error('Cần ghi rõ lý do hủy hóa đơn.')
 const t=now()
 await salonDb.transaction('rw',[salonDb.invoices,salonDb.inventoryLots,salonDb.stockMovements,salonDb.auditEvents],async()=>{
  const current=await salonDb.invoices.get(key)
  if(!current||current.salonId!==a.salonId||current.status!=='issued'||current.amountPaidVnd>0)throw Error('Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại trước khi hủy.')
  const outgoing=await salonDb.stockMovements.where('salonId').equals(a.salonId)
   .filter(row=>row.sourceId===key&&row.direction==='out'&&['retail_sale','service_consumption'].includes(row.movementType)).toArray()
  for(const movement of outgoing){
   if(!movement.lotId)throw Error('Thiếu mã lô của một bút toán xuất kho. Không thể hủy an toàn.')
   const lot=await salonDb.inventoryLots.get(movement.lotId)
   if(!lot||lot.salonId!==a.salonId||lot.productId!==movement.productId)throw Error('Không tìm thấy lô gốc để hoàn kho. Hóa đơn chưa bị hủy.')
   const remaining=lot.quantityRemaining+movement.quantity
   const status=lot.expiresAt&&Date.parse(lot.expiresAt)<=Date.parse(t)?'expired':'active'
   await salonDb.inventoryLots.put({...lot,quantityRemaining:remaining,status,updatedAt:t,revision:lot.revision+1,updatedBy:a.actorId,deviceId:a.deviceId})
   const reversal:StockMovement={id:id(),salonId:a.salonId,productId:movement.productId,lotId:movement.lotId,movementType:'return',direction:'in',quantity:movement.quantity,unitCostVnd:movement.unitCostVnd,occurredAt:t,sourceId:key,notes:'Hoàn kho do hủy hóa đơn '+current.invoiceNumber+' · '+safeReason,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
   await salonDb.stockMovements.add(reversal)
   await salonDb.auditEvents.add(audit(a,'stock_movement',reversal.id,'event_recorded','Hoàn '+movement.quantity+' đơn vị vào kho do hủy hóa đơn'))
  }
  await salonDb.invoices.put({...current,status:'void',voidedAt:t,notes:(current.notes+' · Đã hủy: '+safeReason).slice(0,2000),updatedAt:t,revision:current.revision+1,updatedBy:a.actorId,deviceId:a.deviceId})
  await salonDb.auditEvents.add(audit(a,'invoice',key,'status_changed','Hủy hóa đơn '+current.invoiceNumber+' · '+safeReason))
 })
 const verified=await salonDb.invoices.get(key)
 if(!verified||verified.status!=='void')throw Error('Chưa xác minh được trạng thái hủy hóa đơn.')
 return verified
}
export async function addPayment(a:ActorContext,input:PaymentInput){
 assertActor(a)
 const d=paymentInputSchema.parse(input),invoice=await salonDb.invoices.get(d.invoiceId)
 if(!invoice||invoice.salonId!==a.salonId||!['issued','partially_paid'].includes(invoice.status))throw Error('Hóa đơn không ở trạng thái có thể thanh toán.')
 if(d.amountVnd>invoice.totalVnd-invoice.amountPaidVnd)throw Error('Số tiền thanh toán vượt số dư hóa đơn.')
 let cashSession:CashSession|undefined
 if(d.method==='cash'){cashSession=await salonDb.cashSessions.where('salonId').equals(a.salonId).filter(s=>s.status==='open').first();if(!cashSession)throw Error('Cần mở ca thu ngân trước khi nhận tiền mặt.')}
 const t=now(),payment:Payment={id:id(),salonId:a.salonId,invoiceId:invoice.id,cashSessionId:cashSession?.id??null,method:d.method,amountVnd:d.amountVnd,paidAt:d.paidAt,reference:d.reference,status:'completed',createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 const updated:Invoice={...invoice,amountPaidVnd:invoice.amountPaidVnd+d.amountVnd,status:invoice.amountPaidVnd+d.amountVnd>=invoice.totalVnd?'paid':'partially_paid',updatedAt:t,revision:invoice.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',[salonDb.invoices,salonDb.payments,salonDb.refunds,salonDb.cashSessions,salonDb.commissionPayouts,salonDb.commissionPayoutAdjustments,salonDb.auditEvents],async()=>{
  if(payment.method==='cash'){const session=payment.cashSessionId?await salonDb.cashSessions.get(payment.cashSessionId):undefined;if(!session||session.status!=='open')throw Error('Ca thu ngân vừa đóng. Không thể ghi nhận tiền mặt vào ca đã đóng.')}
  await salonDb.payments.add(payment)
  await salonDb.invoices.put(updated)
  await salonDb.auditEvents.add(audit(a,'payment',payment.id,'paid','Nhận thanh toán '+d.amountVnd+' VND'))
  await reconcileCommissionPayoutsForInvoice(a,updated,{type:'payment',id:payment.id})
 })
 return payment
}
export async function refundPayment(a:ActorContext,input:RefundInput){
 assertActor(a)
 const d=refundInputSchema.parse(input),payment=await salonDb.payments.get(d.paymentId)
 if(!payment||payment.salonId!==a.salonId||payment.status==='void')throw Error('Không tìm thấy khoản thanh toán hợp lệ.')
 const invoice=await salonDb.invoices.get(payment.invoiceId)
 if(!invoice||invoice.salonId!==a.salonId)throw Error('Không tìm thấy hóa đơn.')
 const previous=await salonDb.refunds.where('salonId').equals(a.salonId).filter(r=>r.paymentId===payment.id).toArray(),already=previous.reduce((sum,r)=>sum+r.amountVnd,0)
 if(d.amountVnd>payment.amountVnd-already)throw Error('Số tiền hoàn vượt số tiền đã thu còn lại.')
 let cashSession:CashSession|undefined
 if(d.method==='cash'){cashSession=await salonDb.cashSessions.where('salonId').equals(a.salonId).filter(s=>s.status==='open').first();if(!cashSession)throw Error('Cần mở ca thu ngân trước khi hoàn tiền mặt.')}
 const t=now(),refund:Refund={id:id(),salonId:a.salonId,invoiceId:invoice.id,paymentId:payment.id,cashSessionId:cashSession?.id??null,method:d.method,amountVnd:d.amountVnd,reason:d.reason,refundedAt:d.refundedAt,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 const newPaid=Math.max(0,invoice.amountPaidVnd-d.amountVnd),totalRefunded=already+d.amountVnd
 const updatedPayment:Payment={...payment,status:totalRefunded>=payment.amountVnd?'refunded':'partially_refunded',updatedAt:t,revision:payment.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
 const updatedInvoice:Invoice={...invoice,amountPaidVnd:newPaid,status:newPaid===0?'refunded':newPaid<invoice.totalVnd?'partially_paid':'paid',updatedAt:t,revision:invoice.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',[salonDb.refunds,salonDb.payments,salonDb.invoices,salonDb.cashSessions,salonDb.commissionPayouts,salonDb.commissionPayoutAdjustments,salonDb.auditEvents],async()=>{
  if(refund.method==='cash'){const session=refund.cashSessionId?await salonDb.cashSessions.get(refund.cashSessionId):undefined;if(!session||session.status!=='open')throw Error('Ca thu ngân vừa đóng. Không thể hoàn tiền mặt vào ca đã đóng.')}
  await salonDb.refunds.add(refund)
  await salonDb.payments.put(updatedPayment)
  await salonDb.invoices.put(updatedInvoice)
  await salonDb.auditEvents.add(audit(a,'refund',refund.id,'refunded','Hoàn tiền '+d.amountVnd+' VND'))
  await reconcileCommissionPayoutsForInvoice(a,updatedInvoice,{type:'refund',id:refund.id})
 })
 return refund
}
export async function openCashSession(a:ActorContext,input:CashSessionOpenInput){assertActor(a);const d=cashSessionOpenSchema.parse(input),existing=await salonDb.cashSessions.where('salonId').equals(a.salonId).filter(s=>s.status==='open').first();if(existing)throw Error('Đã có ca thu ngân đang mở.');const t=now(),v:CashSession={id:id(),salonId:a.salonId,openedAt:d.openedAt,closedAt:null,openingFloatVnd:d.openingFloatVnd,expectedCashVnd:null,countedCashVnd:null,differenceVnd:null,status:'open',notes:d.notes,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.cashSessions,salonDb.auditEvents,async()=>{await salonDb.cashSessions.add(v);await salonDb.auditEvents.add(audit(a,'cash_session',v.id,'created','Mở ca thu ngân'))});return v}
export async function listCashSessions(a:ActorContext){assertActor(a);return salonDb.cashSessions.where('salonId').equals(a.salonId).sortBy('openedAt')}
export async function closeCashSession(a:ActorContext,input:CashSessionCloseInput){
 assertActor(a)
 const d=cashSessionCloseSchema.parse(input)
 let updated:CashSession|undefined
 await salonDb.transaction('rw',[salonDb.cashSessions,salonDb.payments,salonDb.refunds,salonDb.expenses,salonDb.auditEvents],async()=>{
  const session=await salonDb.cashSessions.get(d.cashSessionId)
  if(!session||session.salonId!==a.salonId||session.status!=='open')throw Error('Ca thu ngân không ở trạng thái mở.')
  const [payments,refunds,expenses]=await Promise.all([
   salonDb.payments.where('salonId').equals(a.salonId).filter(p=>p.cashSessionId===session.id&&p.method==='cash'&&p.status!=='void').toArray(),
   salonDb.refunds.where('salonId').equals(a.salonId).filter(r=>r.cashSessionId===session.id&&r.method==='cash').toArray(),
   salonDb.expenses.where('salonId').equals(a.salonId).filter(e=>e.cashSessionId===session.id&&e.method==='cash'&&e.status!=='void').toArray(),
  ])
  const expected=session.openingFloatVnd+payments.reduce((n,p)=>n+p.amountVnd,0)-refunds.reduce((n,r)=>n+r.amountVnd,0)-expenses.reduce((n,e)=>n+e.amountVnd,0)
  const t=now()
  updated={...session,closedAt:d.closedAt,expectedCashVnd:expected,countedCashVnd:d.countedCashVnd,differenceVnd:d.countedCashVnd-expected,status:'closed',notes:d.notes||session.notes,updatedAt:t,revision:session.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
  await salonDb.cashSessions.put(updated)
  await salonDb.auditEvents.add(audit(a,'cash_session',session.id,'closed','Đóng ca thu ngân'))
 })
 if(!updated)throw Error('Không đóng được ca thu ngân.')
 return updated
}
export async function createExpense(a:ActorContext,input:ExpenseInput){
 assertActor(a)
 const d=expenseInputSchema.parse(input)
 let session:CashSession|undefined
 if(d.method==='cash'){session=await salonDb.cashSessions.where('salonId').equals(a.salonId).filter(s=>s.status==='open').first();if(!session)throw Error('Cần mở ca thu ngân trước khi ghi chi tiền mặt.')}
 const t=now(),v:Expense={id:id(),salonId:a.salonId,cashSessionId:session?.id??null,category:d.category,amountVnd:d.amountVnd,method:d.method,paidAt:d.paidAt,notes:d.notes,status:'posted',voidedAt:null,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',[salonDb.expenses,salonDb.cashSessions,salonDb.auditEvents],async()=>{
  if(v.method==='cash'){const current=v.cashSessionId?await salonDb.cashSessions.get(v.cashSessionId):undefined;if(!current||current.status!=='open')throw Error('Ca thu ngân vừa đóng. Không thể ghi khoản chi tiền mặt vào ca đã đóng.')}
  await salonDb.expenses.add(v)
  await salonDb.auditEvents.add(audit(a,'expense',v.id,'created','Ghi chi phí '+d.category))
 })
 return v
}
export async function listExpenses(a:ActorContext){assertActor(a);return salonDb.expenses.where('salonId').equals(a.salonId).sortBy('paidAt')}
export async function voidExpense(a:ActorContext,key:string,reason:string){
 assertActor(a)
 const old=await salonDb.expenses.get(key)
 if(!old||old.salonId!==a.salonId||old.status==='void')throw Error('Không tìm thấy khoản chi còn hiệu lực.')
 const safeReason=reason.trim().slice(0,500)
 if(safeReason.length<3)throw Error('Cần ghi rõ lý do hủy khoản chi.')
 const t=now()
 let updated:Expense|undefined
 await salonDb.transaction('rw',[salonDb.expenses,salonDb.cashSessions,salonDb.auditEvents],async()=>{
  const current=await salonDb.expenses.get(key)
  if(!current||current.salonId!==a.salonId||current.status==='void')throw Error('Khoản chi vừa được cập nhật. Vui lòng tải lại.')
  updated={...current,status:'void',voidedAt:t,notes:(current.notes+' · Đã hủy: '+safeReason).slice(0,2000),updatedAt:t,revision:current.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
  await salonDb.expenses.put(updated)
  if(current.method==='cash'&&current.cashSessionId){
   const session=await salonDb.cashSessions.get(current.cashSessionId)
   if(session?.salonId===a.salonId&&session.status==='closed'&&session.expectedCashVnd!==null&&session.countedCashVnd!==null){
    const expected=session.expectedCashVnd+current.amountVnd
    await salonDb.cashSessions.put({...session,expectedCashVnd:expected,differenceVnd:session.countedCashVnd-expected,updatedAt:t,revision:session.revision+1,updatedBy:a.actorId,deviceId:a.deviceId})
    await salonDb.auditEvents.add(audit(a,'cash_session',session.id,'updated','Điều chỉnh đối soát do hủy khoản chi đã ghi nhận'))
   }
  }
  await salonDb.auditEvents.add(audit(a,'expense',key,'archived','Hủy khoản chi '+current.category+' · '+safeReason))
 })
 const verified=await salonDb.expenses.get(key)
 if(!verified||verified.status!=='void')throw Error('Chưa xác minh được trạng thái hủy khoản chi.')
 return updated??verified
}
export async function getSalesReport(a:ActorContext,startAt:string,endAt:string){
 assertActor(a)
 if(Date.parse(endAt)<=Date.parse(startAt))throw Error('Khoảng báo cáo không hợp lệ.')
 const [invoices,payments,refunds,allPayments,allRefunds,expenses,movements,policies]=await Promise.all([
  salonDb.invoices.where('salonId').equals(a.salonId).filter(x=>x.issuedAt>=startAt&&x.issuedAt<endAt&&x.status!=='void').toArray(),
  salonDb.payments.where('salonId').equals(a.salonId).filter(x=>x.paidAt>=startAt&&x.paidAt<endAt&&x.status!=='void').toArray(),
  salonDb.refunds.where('salonId').equals(a.salonId).filter(x=>x.refundedAt>=startAt&&x.refundedAt<endAt).toArray(),
  salonDb.payments.where('salonId').equals(a.salonId).toArray(),
  salonDb.refunds.where('salonId').equals(a.salonId).toArray(),
  salonDb.expenses.where('salonId').equals(a.salonId).filter(x=>x.paidAt>=startAt&&x.paidAt<endAt&&x.status!=='void').toArray(),
  salonDb.stockMovements.where('salonId').equals(a.salonId).filter(x=>x.occurredAt>=startAt&&x.occurredAt<endAt&&x.direction==='out').toArray(),
  salonDb.commissionPolicies.where('salonId').equals(a.salonId).toArray(),
 ])
 const invoiceIds=new Set(invoices.map(x=>x.id))
 const linked=movements.filter(x=>x.sourceId&&invoiceIds.has(x.sourceId))
 const retailProductCostVnd=linked.filter(x=>x.movementType==='retail_sale').reduce((n,x)=>n+x.quantity*x.unitCostVnd,0)
 const serviceConsumablesCostVnd=movements.filter(x=>x.movementType==='service_consumption'&&(!x.sourceId||invoiceIds.has(x.sourceId))).reduce((n,x)=>n+x.quantity*x.unitCostVnd,0)
 const estimatedCommissionVnd=invoices.reduce((total,invoice)=>total+calculateInvoiceCommission(invoice,allPayments,allRefunds,policies).reduce((sum,line)=>sum+line.commissionVnd,0),0)
 const collectedVnd=payments.reduce((n,x)=>n+x.amountVnd,0)
 const refundedVnd=refunds.reduce((n,x)=>n+x.amountVnd,0)
 const expensesVnd=expenses.reduce((n,x)=>n+x.amountVnd,0)
 return{
  invoiceCount:invoices.length,grossSalesVnd:invoices.reduce((n,x)=>n+x.totalVnd,0),
  collectedVnd,refundedVnd,expensesVnd,netCollectedVnd:collectedVnd-refundedVnd-expensesVnd,
  retailProductCostVnd,serviceConsumablesCostVnd,estimatedCommissionVnd,
  taxAssessedVnd:invoices.reduce((n,x)=>n+x.taxVnd,0),
 }
}
export async function listPayments(a:ActorContext){assertActor(a);return salonDb.payments.where('salonId').equals(a.salonId).sortBy('paidAt')}
export async function listRefunds(a:ActorContext){assertActor(a);return salonDb.refunds.where('salonId').equals(a.salonId).sortBy('refundedAt')}
export async function listExpenses(a:ActorContext){assertActor(a);return salonDb.expenses.where('salonId').equals(a.salonId).sortBy('paidAt')}
export async function voidExpense(a:ActorContext,key:string,reason:string){
 assertActor(a)
 const old=await salonDb.expenses.get(key)
 if(!old||old.salonId!==a.salonId||old.status==='void')throw Error('Không tìm thấy khoản chi còn hiệu lực.')
 const safeReason=reason.trim().slice(0,500)
 if(safeReason.length<3)throw Error('Cần ghi rõ lý do hủy khoản chi.')
 const t=now(),updated:Expense={...old,status:'void',voidedAt:t,notes:(old.notes+' · Đã hủy: '+safeReason).slice(0,2000),updatedAt:t,revision:old.revision+1,updatedBy:a.actorId,deviceId:a.deviceId}
 await salonDb.transaction('rw',salonDb.expenses,salonDb.auditEvents,async()=>{await salonDb.expenses.put(updated);await salonDb.auditEvents.add(audit(a,'expense',key,'archived','Hủy khoản chi '+old.category+' · '+safeReason))})
 const verified=await salonDb.expenses.get(key)
 if(!verified||verified.status!=='void')throw Error('Chưa xác minh được trạng thái hủy khoản chi.')
 return verified
}

export async function listDevices(a:ActorContext){assertActor(a);return salonDb.devices.where('salonId').equals(a.salonId).sortBy('createdAt')}
export async function registerDevice(a:ActorContext,input:{label:string;platform:string;publicKey?:string|null}){assertActor(a);const label=input.label.trim(),platform=input.platform.trim();if(!label||label.length>100||!platform||platform.length>80)throw Error('Tên thiết bị hoặc nền tảng không hợp lệ.');const existing=await salonDb.devices.where('salonId').equals(a.salonId).filter(d=>d.deviceId===a.deviceId).first();if(existing){if(existing.status==='revoked')throw Error('Thiết bị đã bị thu hồi.');return existing}const t=now(),v:DeviceRecord={id:id(),salonId:a.salonId,deviceId:a.deviceId,label,platform,status:'pending',publicKey:input.publicKey??null,approvedAt:null,revokedAt:null,lastSeenAt:t,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId};await salonDb.transaction('rw',salonDb.devices,salonDb.auditEvents,async()=>{await salonDb.devices.add(v);await salonDb.auditEvents.add(audit(a,'device',v.id,'created','Đăng ký thiết bị '+label))});return v}
export async function approveDevice(a:ActorContext,key:string){assertActor(a);const old=await salonDb.devices.get(key);if(!old||old.salonId!==a.salonId||old.status!=='pending')throw Error('Thiết bị không ở trạng thái chờ duyệt.');const t=now(),v:DeviceRecord={...old,status:'approved',approvedAt:t,updatedAt:t,updatedBy:a.actorId,revision:old.revision+1};await salonDb.transaction('rw',salonDb.devices,salonDb.auditEvents,async()=>{await salonDb.devices.put(v);await salonDb.auditEvents.add(audit(a,'device',key,'approved','Duyệt thiết bị '+old.label))});return v}
export async function revokeDevice(a:ActorContext,key:string){assertActor(a);const old=await salonDb.devices.get(key);if(!old||old.salonId!==a.salonId)throw Error('Không tìm thấy thiết bị.');const t=now(),v:DeviceRecord={...old,status:'revoked',revokedAt:t,updatedAt:t,updatedBy:a.actorId,revision:old.revision+1};await salonDb.transaction('rw',salonDb.devices,salonDb.auditEvents,async()=>{await salonDb.devices.put(v);await salonDb.auditEvents.add(audit(a,'device',key,'revoked','Thu hồi thiết bị '+old.label))});return v}
export async function appendEncryptedChange(a:ActorContext,input:{entityType:string;entityId:string;operation:'create'|'update'|'archive';baseRevision:number;revision:number;encryptedPayload:string}){assertActor(a);if(!input.encryptedPayload.trim()||input.encryptedPayload.length>5_000_000)throw Error('Payload đồng bộ mã hóa không hợp lệ.');if(!input.entityType.trim()||!input.entityId.trim()||input.revision<=input.baseRevision)throw Error('Thông tin revision không hợp lệ.');const device=await salonDb.devices.where('salonId').equals(a.salonId).filter(d=>d.deviceId===a.deviceId&&d.status==='approved').first();if(!device)throw Error('Thiết bị chưa được Owner phê duyệt.');const t=now(),v:ChangeLog={id:id(),salonId:a.salonId,entityType:input.entityType,entityId:input.entityId,operation:input.operation,baseRevision:input.baseRevision,entityRevision:input.revision,encryptedPayload:input.encryptedPayload,createdAt:t,syncedAt:null,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.changeLogs.add(v);return v}
export async function listPendingChanges(a:ActorContext){assertActor(a);return salonDb.changeLogs.where('salonId').equals(a.salonId).filter(x=>x.syncedAt===null).sortBy('createdAt')}
export async function markChangesSynced(a:ActorContext,keys:string[]){assertActor(a);const t=now();await salonDb.transaction('rw',salonDb.changeLogs,salonDb.auditEvents,async()=>{for(const key of keys){const old=await salonDb.changeLogs.get(key);if(!old||old.salonId!==a.salonId)throw Error('Change log không thuộc salon hiện tại.');await salonDb.changeLogs.put({...old,syncedAt:t,updatedAt:t,updatedBy:a.actorId,revision:old.revision+1})}await salonDb.auditEvents.add(audit(a,'change_log',keys.join(','),'synced','Đánh dấu đồng bộ '+keys.length+' thay đổi'))})}
export async function recordSyncConflict(a:ActorContext,input:{entityType:string;entityId:string;localRevision:number;remoteRevision:number}){assertActor(a);if(!input.entityType.trim()||!input.entityId.trim()||input.localRevision<0||input.remoteRevision<0||input.localRevision===input.remoteRevision)throw Error('Thông tin xung đột không hợp lệ.');const t=now(),v:SyncConflict={id:id(),salonId:a.salonId,...input,detectedAt:t,status:'open',resolution:null,createdAt:t,updatedAt:t,revision:1,createdBy:a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.syncConflicts,salonDb.auditEvents,async()=>{await salonDb.syncConflicts.add(v);await salonDb.auditEvents.add(audit(a,'sync_conflict',v.id,'created','Phát hiện xung đột đồng bộ'))});return v}
export async function listSyncConflicts(a:ActorContext){assertActor(a);return salonDb.syncConflicts.where('salonId').equals(a.salonId).sortBy('detectedAt')}
export async function resolveSyncConflict(a:ActorContext,key:string,resolution:string){assertActor(a);const old=await salonDb.syncConflicts.get(key);if(!old||old.salonId!==a.salonId||old.status!=='open')throw Error('Xung đột không tồn tại hoặc đã xử lý.');const t=now(),v:SyncConflict={...old,status:'resolved',resolution:resolution.trim().slice(0,1000),updatedAt:t,updatedBy:a.actorId,revision:old.revision+1};await salonDb.transaction('rw',salonDb.syncConflicts,salonDb.auditEvents,async()=>{await salonDb.syncConflicts.put(v);await salonDb.auditEvents.add(audit(a,'sync_conflict',key,'resolved','Đã xử lý xung đột đồng bộ'))});return v}
export async function updateSyncCursor(a:ActorContext,input:{peerDeviceId:string;lastSyncedAt:string|null;lastChangeId:string|null}){assertActor(a);const old=await salonDb.syncCursors.where('salonId').equals(a.salonId).filter(x=>x.peerDeviceId===input.peerDeviceId).first(),t=now(),v:SyncCursor={id:old?.id??id(),salonId:a.salonId,...input,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.syncCursors.put(v);return v}


export async function archiveCustomers(a:ActorContext,keys:string[]){assertActor(a);const unique=[...new Set(keys.filter(Boolean))];if(!unique.length)return 0;const t=now();let archivedCount=0;await salonDb.transaction('rw',salonDb.customers,salonDb.auditEvents,async()=>{const rows=await Promise.all(unique.map(key=>salonDb.customers.get(key)));if(rows.some(row=>!row||row.salonId!==a.salonId))throw Error('Danh sách có hồ sơ không thuộc salon hiện tại hoặc không còn tồn tại.');for(const row of rows){if(!row||row.archivedAt)continue;await salonDb.customers.put({...row,archivedAt:t,updatedAt:t,updatedBy:a.actorId,deviceId:a.deviceId,revision:row.revision+1});await salonDb.auditEvents.add(audit(a,'customer',row.id,'archived','Lưu trữ khách hàng theo thao tác hàng loạt'));archivedCount++}});return archivedCount}
export async function listCustomerGroups(a:ActorContext){assertActor(a);return salonDb.customerGroups.where('salonId').equals(a.salonId).sortBy('name')}
export async function saveCustomerGroup(a:ActorContext,input:CustomerGroupInput,key?:string){assertActor(a);const d=customerGroupInputSchema.parse(input),old=key?await salonDb.customerGroups.get(key):undefined;if(old&&old.salonId!==a.salonId)throw Error('Không tìm thấy nhóm khách hàng.');const duplicate=await salonDb.customerGroups.where('salonId').equals(a.salonId).filter(row=>row.active&&row.name.toLocaleLowerCase('vi')===d.name.toLocaleLowerCase('vi')&&row.id!==key).first();if(duplicate)throw Error('Tên nhóm khách hàng đã tồn tại.');const t=now(),value:CustomerGroup={id:old?.id??id(),salonId:a.salonId,...d,createdAt:old?.createdAt??t,updatedAt:t,revision:(old?.revision??0)+1,createdBy:old?.createdBy??a.actorId,updatedBy:a.actorId,deviceId:a.deviceId};await salonDb.transaction('rw',salonDb.customerGroups,salonDb.auditEvents,async()=>{await salonDb.customerGroups.put(value);await salonDb.auditEvents.add(audit(a,'customer_group',value.id,old?'updated':'created',old?'Cập nhật nhóm khách hàng':'Tạo nhóm khách hàng'))});return value}
export async function archiveCustomerGroup(a:ActorContext,key:string){assertActor(a);const old=await salonDb.customerGroups.get(key);if(!old||old.salonId!==a.salonId)throw Error('Không tìm thấy nhóm khách hàng.');const linked=await salonDb.customers.where('salonId').equals(a.salonId).filter(row=>(row.groupIds??[]).includes(key)&&!row.archivedAt).count();if(linked)throw Error('Nhóm đang được gắn với '+linked+' khách hàng. Hãy chuyển nhóm khách sang nhóm khác trước khi lưu trữ.');const t=now();await salonDb.transaction('rw',salonDb.customerGroups,salonDb.auditEvents,async()=>{await salonDb.customerGroups.put({...old,active:false,updatedAt:t,updatedBy:a.actorId,revision:old.revision+1});await salonDb.auditEvents.add(audit(a,'customer_group',key,'archived','Lưu trữ nhóm khách hàng'))})}

export async function recordAssistantSensitiveReadConsent(a:ActorContext,scope:string){assertActor(a);const safeScope=scope.trim().slice(0,120)||'sensitive salon data';const event=audit(a,'assistant_access','ena-sensitive-read','event_recorded','Owner đã cấp quyền đọc dữ liệu nhạy cảm cho ENA: '+safeScope);await salonDb.auditEvents.add(event);return event}
