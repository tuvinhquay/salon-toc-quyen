import React from 'react'
import ReactDOM from 'react-dom/client'
import { EmployeeApp } from './EmployeeApp'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Không tìm thấy phần tử khởi chạy Employee App.')

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <EmployeeApp />
  </React.StrictMode>,
)
