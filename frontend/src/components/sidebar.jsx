import logo from "../assets/logo_maior.png";
import { Link } from "react-router-dom";

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="brand">
                <Link to="/" className="brand">
                <img src={logo} className="brand-logo" alt="Bautrack" />
                </Link>
                <div>
                    <strong>Bautrack</strong>
                    <span>Gestão de obras</span>
                </div>
            </div>

            <nav className="nav-list" aria-label="Modulos do sistema">
                <Link to="/#obras">Obras</Link>
                <Link to="/#metas">Metas</Link>
                <Link to="/equipe">Equipe</Link>
            </nav>
        </aside>
    );
}

export default Sidebar;
